import os
import uuid
import json
import logging
import base64
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional, List

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field

from emergentintegrations.llm.chat import (
    LlmChat,
    UserMessage,
    ImageContent,
    FileContentWithMimeType,
)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

# Mongo
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
EMERGENT_AUTH_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

# Billing config
MERCHANT_UPI_ID = os.environ.get("MERCHANT_UPI_ID", "mediclear@upi")
MERCHANT_NAME = os.environ.get("MERCHANT_NAME", "ExplainReports")
PRICE_PER_SCAN = int(os.environ.get("PRICE_PER_SCAN", "5"))
PRICE_MONTHLY = int(os.environ.get("PRICE_MONTHLY", "49"))
FREE_QUOTA = int(os.environ.get("FREE_QUOTA", "3"))

app = FastAPI()
api_router = APIRouter(prefix="/api")


# ---------------- Models ----------------
class GoogleAuthIn(BaseModel):
    session_id: str
    device_label: Optional[str] = None


class UserOut(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    session_started_at: Optional[str] = None
    device_label: Optional[str] = None


class AnalyzeReportIn(BaseModel):
    image_base64: Optional[str] = None  # JPEG/PNG/WEBP base64 (no data URI prefix)
    mime_type: str = "image/jpeg"
    pdf_base64: Optional[str] = None
    title: Optional[str] = None
    language: str = "en"  # BCP-47 code, e.g. "en", "hi", "fr", "ta", "es", ...
    language_name: str = "English"  # human-readable name for the model prompt


class TranslateIn(BaseModel):
    language: str = "en"
    language_name: str = "English"


class ReportOut(BaseModel):
    id: str
    user_id: str
    title: str
    mime_type: str
    created_at: str
    analyses: dict  # { "en": {...}, "hi": {...}, ... }
    image_preview: Optional[str] = None
    pdf_base64: Optional[str] = None  # kept for re-translation; not returned in list


class ReminderIn(BaseModel):
    medicine_name: str
    dosage: str
    times: List[str]  # ["08:00", "20:00"]
    notes: Optional[str] = ""
    active: bool = True


class ReminderOut(ReminderIn):
    id: str
    user_id: str
    created_at: str


class BillingStatus(BaseModel):
    free_used: int
    free_total: int
    paid_credits: int
    subscription_until: Optional[str] = None
    is_subscribed: bool
    can_analyze: bool
    price_per_scan: int
    price_monthly: int
    currency: str = "INR"
    referral_code: Optional[str] = None
    referrals_redeemed: int = 0


class RedeemReferralIn(BaseModel):
    code: str


class OrderIn(BaseModel):
    plan: str  # "scan" | "monthly"


class OrderOut(BaseModel):
    id: str
    plan: str
    amount: int
    currency: str
    status: str
    upi_uri: str
    upi_id: str
    merchant_name: str
    txn_ref: str
    created_at: str


class ConfirmOrderIn(BaseModel):
    utr: Optional[str] = ""  # UPI Transaction Reference user types in


# --------------- Billing helpers ---------------
def is_subscribed(user: dict) -> bool:
    sub = user.get("subscription_until")
    if not sub:
        return False
    if isinstance(sub, str):
        try:
            sub = datetime.fromisoformat(sub.replace("Z", "+00:00"))
        except Exception:
            return False
    if sub.tzinfo is None:
        sub = sub.replace(tzinfo=timezone.utc)
    return sub > datetime.now(timezone.utc)


def billing_status_for(user: dict) -> BillingStatus:
    free_used = int(user.get("free_credits_used", 0) or 0)
    paid_credits = int(user.get("paid_credits", 0) or 0)
    sub_until = user.get("subscription_until")
    if isinstance(sub_until, datetime):
        sub_until_str = sub_until.replace(tzinfo=sub_until.tzinfo or timezone.utc).isoformat()
    elif isinstance(sub_until, str):
        sub_until_str = sub_until
    else:
        sub_until_str = None
    subscribed = is_subscribed(user)
    can = subscribed or paid_credits > 0 or free_used < FREE_QUOTA
    return BillingStatus(
        free_used=min(free_used, FREE_QUOTA),
        free_total=FREE_QUOTA,
        paid_credits=paid_credits,
        subscription_until=sub_until_str,
        is_subscribed=subscribed,
        can_analyze=can,
        price_per_scan=PRICE_PER_SCAN,
        price_monthly=PRICE_MONTHLY,
        referral_code=user.get("referral_code"),
        referrals_redeemed=int(user.get("referrals_redeemed", 0) or 0),
    )


def _new_referral_code() -> str:
    """6-char uppercase alphanumeric, no confusing chars (0/O/1/I)."""
    import secrets
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


async def ensure_referral_code(user: dict) -> str:
    if user.get("referral_code"):
        return user["referral_code"]
    for _ in range(8):
        code = _new_referral_code()
        existing = await db.users.find_one({"referral_code": code}, {"_id": 0, "user_id": 1})
        if not existing:
            await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"referral_code": code}})
            user["referral_code"] = code
            return code
    raise HTTPException(status_code=500, detail="Could not allocate referral code")


async def consume_quota(user: dict) -> str:
    """Decrement user's quota. Returns the source used: 'subscription' | 'paid' | 'free'.
    Raises HTTPException(402) if no quota remaining."""
    if is_subscribed(user):
        return "subscription"
    paid = int(user.get("paid_credits", 0) or 0)
    if paid > 0:
        await db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"paid_credits": -1}})
        return "paid"
    free_used = int(user.get("free_credits_used", 0) or 0)
    if free_used < FREE_QUOTA:
        await db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"free_credits_used": 1}})
        return "free"
    raise HTTPException(status_code=402, detail="No analysis quota remaining")


async def refund_quota(user_id: str, source: str) -> None:
    """Refund a credit consumed because the AI analysis failed."""
    if source == "paid":
        await db.users.update_one({"user_id": user_id}, {"$inc": {"paid_credits": 1}})
    elif source == "free":
        await db.users.update_one({"user_id": user_id}, {"$inc": {"free_credits_used": -1}})
    # Subscription: nothing to refund


# ---------------- Auth helpers ----------------
async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires_at = session.get("expires_at")
    if isinstance(expires_at, datetime):
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    user["_session"] = session  # piggy-back for /me
    return user


# ---------------- Auth routes ----------------
@api_router.get("/")
async def root():
    return {"message": "ExplainReports API", "ok": True}


@api_router.post("/auth/google")
async def auth_google(payload: GoogleAuthIn):
    """Exchange session_id from Emergent Google Auth for our session_token."""
    async with httpx.AsyncClient(timeout=15) as http_client:
        resp = await http_client.get(
            EMERGENT_AUTH_URL,
            headers={"X-Session-ID": payload.session_id},
        )
    if resp.status_code != 200:
        logger.error(f"Emergent auth failed: {resp.status_code} {resp.text}")
        raise HTTPException(status_code=401, detail="Google auth failed")
    data = resp.json()
    email = data.get("email")
    name = data.get("name") or email
    picture = data.get("picture")
    session_token = data.get("session_token")
    if not (email and session_token):
        raise HTTPException(status_code=401, detail="Incomplete auth data")

    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one(
            {
                "user_id": user_id,
                "email": email,
                "name": name,
                "picture": picture,
                "created_at": datetime.now(timezone.utc),
            }
        )

    expires_at = datetime.now(timezone.utc) + timedelta(days=7)

    # Single-device login: invalidate any existing sessions for this user
    # so previous device sessions are kicked out on next request (returns 401).
    await db.user_sessions.delete_many({"user_id": user_id})

    await db.user_sessions.update_one(
        {"session_token": session_token},
        {
            "$set": {
                "session_token": session_token,
                "user_id": user_id,
                "expires_at": expires_at,
                "created_at": datetime.now(timezone.utc),
                "device_label": payload.device_label or "Unknown device",
            }
        },
        upsert=True,
    )

    return {
        "session_token": session_token,
        "user": {
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
        },
    }


@api_router.get("/auth/me", response_model=UserOut)
async def auth_me(user: dict = Depends(get_current_user)):
    sess = user.get("_session") or {}
    started = sess.get("created_at")
    if isinstance(started, datetime):
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        started_str = started.isoformat()
    else:
        started_str = None
    return UserOut(
        user_id=user["user_id"],
        email=user["email"],
        name=user.get("name", ""),
        picture=user.get("picture"),
        session_started_at=started_str,
        device_label=sess.get("device_label"),
    )


@api_router.post("/auth/logout")
async def auth_logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
        await db.user_sessions.delete_one({"session_token": token})
    return {"ok": True}


# ---------------- LLM analysis ----------------
ANALYSIS_INSTRUCTION = (
    "You are a careful, friendly medical assistant. The user has uploaded a doctor's "
    "prescription or a lab report. Analyze it and return ONLY a valid JSON object "
    "(no markdown, no commentary) with this exact schema:\n"
    "{\n"
    '  "document_type": "prescription" | "lab_report" | "other",\n'
    '  "title": "short title in the requested language",\n'
    '  "summary": "2-4 sentence simple explanation for the patient in the requested language",\n'
    '  "medicines": [\n'
    '     {"name": "...", "dosage": "...", "timing": "morning/afternoon/night or specific time", '
    '"duration": "e.g. 5 days", "purpose": "what it treats in simple words"}\n'
    "  ],\n"
    '  "lab_values": [\n'
    '     {"name": "...", "value": "...", "unit": "...", "normal_range": "...", '
    '"status": "normal" | "high" | "low", "meaning": "what it means in simple words"}\n'
    "  ],\n"
    '  "recommendations": ["short actionable suggestion 1", "..."],\n'
    '  "warnings": ["important warning if any, else empty"]\n'
    "}\n"
    "If the document is unclear or not a medical document, return reasonable empty arrays and a polite summary. "
    "Always be conservative — DO NOT make up dosages or numbers; only include what is clearly written."
)


async def analyze_with_gemini(language_name: str, image_b64: Optional[str], mime_type: str, pdf_b64: Optional[str]) -> dict:
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="EMERGENT_LLM_KEY not configured")

    lang_label = language_name or "English"
    system_msg = (
        ANALYSIS_INSTRUCTION
        + f"\nRespond entirely in {lang_label}. Use the native script of {lang_label} for all text fields."
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"analyze-{uuid.uuid4().hex[:8]}",
        system_message=system_msg,
    ).with_model("gemini", "gemini-3.1-pro-preview")

    file_contents = []
    tmp_path = None
    if image_b64:
        file_contents.append(ImageContent(image_base64=image_b64))
    elif pdf_b64:
        # Gemini accepts PDFs via FileContentWithMimeType
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        tmp.write(base64.b64decode(pdf_b64))
        tmp.flush()
        tmp.close()
        tmp_path = tmp.name
        file_contents.append(FileContentWithMimeType(file_path=tmp_path, mime_type="application/pdf"))
    else:
        raise HTTPException(status_code=400, detail="No image or pdf provided")

    user_msg = UserMessage(
        text=f"Please analyze this medical document and return the JSON. Language: {lang_label}.",
        file_contents=file_contents,
    )
    try:
        text = await chat.send_message(user_msg)
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except Exception:
                pass

    # Parse JSON robustly
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    # extract first { ... last }
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1:
        cleaned = cleaned[start : end + 1]
    try:
        return json.loads(cleaned)
    except Exception as e:
        logger.warning(f"Failed to parse JSON: {e}; raw len={len(text)}")
        return {
            "document_type": "other",
            "title": "Analysis",
            "summary": text[:600],
            "medicines": [],
            "lab_values": [],
            "recommendations": [],
            "warnings": [],
        }


# ---------------- Billing routes ----------------
@api_router.get("/billing/status", response_model=BillingStatus)
async def billing_status_route(user: dict = Depends(get_current_user)):
    # Auto-allocate referral code on first call
    await ensure_referral_code(user)
    fresh = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return billing_status_for(fresh or user)


@api_router.post("/referral/redeem", response_model=BillingStatus)
async def redeem_referral(payload: RedeemReferralIn, user: dict = Depends(get_current_user)):
    code = (payload.code or "").strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Enter a code")
    if user.get("referral_code") == code:
        raise HTTPException(status_code=400, detail="You can't redeem your own code")
    if user.get("referred_by"):
        raise HTTPException(status_code=400, detail="You've already redeemed a referral code")
    referrer = await db.users.find_one({"referral_code": code}, {"_id": 0})
    if not referrer:
        raise HTTPException(status_code=404, detail="Invalid referral code")
    # +1 paid credit (bonus scan) for both sides
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"referred_by": referrer["user_id"]}, "$inc": {"paid_credits": 1}},
    )
    await db.users.update_one(
        {"user_id": referrer["user_id"]},
        {"$inc": {"paid_credits": 1, "referrals_redeemed": 1}},
    )
    fresh = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return billing_status_for(fresh or user)


def _upi_uri(amount: int, note: str, txn_ref: str) -> str:
    from urllib.parse import quote
    return (
        f"upi://pay?pa={quote(MERCHANT_UPI_ID)}"
        f"&pn={quote(MERCHANT_NAME)}"
        f"&am={amount}"
        f"&cu=INR"
        f"&tn={quote(note)}"
        f"&tr={quote(txn_ref)}"
    )


@api_router.post("/billing/orders", response_model=OrderOut)
async def create_order(payload: OrderIn, user: dict = Depends(get_current_user)):
    plan = (payload.plan or "").lower()
    if plan == "scan":
        amount = PRICE_PER_SCAN
        note = f"ExplainReports 1 scan credit"
    elif plan == "monthly":
        amount = PRICE_MONTHLY
        note = f"ExplainReports monthly subscription"
    else:
        raise HTTPException(status_code=400, detail="Invalid plan")

    order_id = f"ord_{uuid.uuid4().hex[:12]}"
    txn_ref = f"MC{uuid.uuid4().hex[:10].upper()}"
    upi_uri = _upi_uri(amount, note, txn_ref)
    now = datetime.now(timezone.utc)
    doc = {
        "id": order_id,
        "user_id": user["user_id"],
        "plan": plan,
        "amount": amount,
        "currency": "INR",
        "status": "pending",
        "upi_uri": upi_uri,
        "upi_id": MERCHANT_UPI_ID,
        "merchant_name": MERCHANT_NAME,
        "txn_ref": txn_ref,
        "created_at": now.isoformat(),
        "utr": "",
    }
    await db.orders.insert_one(doc)
    return OrderOut(
        id=doc["id"], plan=plan, amount=amount, currency="INR",
        status="pending", upi_uri=upi_uri, upi_id=MERCHANT_UPI_ID,
        merchant_name=MERCHANT_NAME, txn_ref=txn_ref, created_at=doc["created_at"],
    )


@api_router.post("/billing/orders/{order_id}/confirm", response_model=BillingStatus)
async def confirm_order(order_id: str, payload: ConfirmOrderIn, user: dict = Depends(get_current_user)):
    order = await db.orders.find_one({"id": order_id, "user_id": user["user_id"]}, {"_id": 0})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["status"] == "paid":
        # already credited; just return latest status
        fresh = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
        return billing_status_for(fresh or user)

    # Mark order as paid + record UTR (manual UPI mode — trust user click;
    # merchant verifies in UPI app history later).
    await db.orders.update_one(
        {"id": order_id},
        {"$set": {
            "status": "paid",
            "utr": (payload.utr or "").strip(),
            "paid_at": datetime.now(timezone.utc).isoformat(),
        }},
    )

    # Credit user
    if order["plan"] == "scan":
        await db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"paid_credits": 1}})
    elif order["plan"] == "monthly":
        # Extend subscription by 30 days from now (or from current end if active)
        existing = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
        base = datetime.now(timezone.utc)
        if existing and is_subscribed(existing):
            sub = existing["subscription_until"]
            if isinstance(sub, str):
                sub = datetime.fromisoformat(sub.replace("Z", "+00:00"))
            if sub.tzinfo is None:
                sub = sub.replace(tzinfo=timezone.utc)
            base = sub
        new_until = (base + timedelta(days=30)).isoformat()
        await db.users.update_one(
            {"user_id": user["user_id"]},
            {"$set": {"subscription_until": new_until}},
        )

    fresh = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return billing_status_for(fresh or user)


@api_router.get("/billing/orders")
async def list_orders(user: dict = Depends(get_current_user)):
    docs = await db.orders.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return docs


# ---------------- Report routes ----------------
@api_router.post("/reports/analyze", response_model=ReportOut)
async def analyze_report(payload: AnalyzeReportIn, user: dict = Depends(get_current_user)):
    if not payload.image_base64 and not payload.pdf_base64:
        raise HTTPException(status_code=400, detail="Provide image_base64 or pdf_base64")

    # ---- Billing gate ----
    source = await consume_quota(user)

    user_lang = (payload.language or "en").lower()
    user_lang_name = payload.language_name or "English"

    try:
        # Always generate English (for default UI fallback) + user's chosen language
        analysis_en = await analyze_with_gemini("English", payload.image_base64, payload.mime_type, payload.pdf_base64)
        analyses = {"en": analysis_en}
        if user_lang != "en":
            analyses[user_lang] = await analyze_with_gemini(
                user_lang_name, payload.image_base64, payload.mime_type, payload.pdf_base64
            )
    except HTTPException:
        await refund_quota(user["user_id"], source)
        raise
    except Exception as e:
        await refund_quota(user["user_id"], source)
        logger.error(f"analyze failed, refunded {source}: {e}")
        raise HTTPException(status_code=502, detail="AI analysis failed. Your credit has been refunded.")

    report_id = f"rep_{uuid.uuid4().hex[:12]}"
    title = payload.title or analyses.get(user_lang, analysis_en).get("title") or "Medical Report"

    preview = payload.image_base64[:120000] if payload.image_base64 else None

    doc = {
        "id": report_id,
        "user_id": user["user_id"],
        "title": title,
        "mime_type": payload.mime_type if payload.image_base64 else "application/pdf",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "analyses": analyses,
        "image_preview": preview,
        # Keep raw source so we can translate to additional languages on demand
        "source_image_base64": payload.image_base64,
        "source_pdf_base64": payload.pdf_base64,
        "source_mime_type": payload.mime_type if payload.image_base64 else "application/pdf",
    }
    await db.reports.insert_one(doc)
    return _serialize_report(doc)


def _serialize_report(doc: dict, include_source: bool = False) -> ReportOut:
    return ReportOut(
        id=doc["id"],
        user_id=doc["user_id"],
        title=doc["title"],
        mime_type=doc["mime_type"],
        created_at=doc["created_at"],
        analyses=doc.get("analyses") or {
            # backward compat for older docs
            "en": doc.get("analysis_en", {}),
            **({"hi": doc.get("analysis_hi")} if doc.get("analysis_hi") else {}),
        },
        image_preview=doc.get("image_preview"),
        pdf_base64=None,
    )


@api_router.post("/reports/{report_id}/translate", response_model=ReportOut)
async def translate_report(report_id: str, payload: TranslateIn, user: dict = Depends(get_current_user)):
    doc = await db.reports.find_one({"id": report_id, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found")
    lang = (payload.language or "en").lower()
    analyses = doc.get("analyses") or {}
    # backward-compat: migrate old fields into analyses map
    if not analyses:
        if doc.get("analysis_en"):
            analyses["en"] = doc["analysis_en"]
        if doc.get("analysis_hi"):
            analyses["hi"] = doc["analysis_hi"]
    if lang in analyses:
        doc["analyses"] = analyses
        return _serialize_report(doc)

    # Generate fresh analysis in requested language from the original source
    img = doc.get("source_image_base64")
    pdf = doc.get("source_pdf_base64")
    mime = doc.get("source_mime_type", "image/jpeg")
    if not img and not pdf:
        # fallback: ask model to translate the English analysis
        en = analyses.get("en") or {}
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"tx-{uuid.uuid4().hex[:8]}",
            system_message=(
                f"Translate this medical analysis JSON into {payload.language_name}. "
                "Keep the same JSON schema; translate every text field. Return ONLY JSON, no markdown."
            ),
        ).with_model("gemini", "gemini-3.1-pro-preview")
        text = await chat.send_message(UserMessage(text=json.dumps(en, ensure_ascii=False)))
        cleaned = text.strip().strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
        s, e = cleaned.find("{"), cleaned.rfind("}")
        if s != -1 and e != -1:
            cleaned = cleaned[s : e + 1]
        try:
            new_analysis = json.loads(cleaned)
        except Exception:
            new_analysis = en
    else:
        new_analysis = await analyze_with_gemini(payload.language_name, img, mime, pdf)

    analyses[lang] = new_analysis
    await db.reports.update_one({"id": report_id}, {"$set": {"analyses": analyses}})
    doc["analyses"] = analyses
    return _serialize_report(doc)


@api_router.get("/reports", response_model=List[ReportOut])
async def list_reports(user: dict = Depends(get_current_user)):
    docs = await db.reports.find(
        {"user_id": user["user_id"]},
        {"_id": 0, "source_image_base64": 0, "source_pdf_base64": 0},
    ).sort("created_at", -1).to_list(200)
    return [_serialize_report(d) for d in docs]


@api_router.get("/reports/{report_id}", response_model=ReportOut)
async def get_report(report_id: str, user: dict = Depends(get_current_user)):
    doc = await db.reports.find_one(
        {"id": report_id, "user_id": user["user_id"]},
        {"_id": 0, "source_image_base64": 0, "source_pdf_base64": 0},
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found")
    return _serialize_report(doc)


@api_router.delete("/reports/{report_id}")
async def delete_report(report_id: str, user: dict = Depends(get_current_user)):
    res = await db.reports.delete_one({"id": report_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Report not found")
    return {"ok": True}


# ---------------- Reminders ----------------
@api_router.post("/reminders", response_model=ReminderOut)
async def create_reminder(payload: ReminderIn, user: dict = Depends(get_current_user)):
    rid = f"rem_{uuid.uuid4().hex[:12]}"
    doc = {
        "id": rid,
        "user_id": user["user_id"],
        "medicine_name": payload.medicine_name,
        "dosage": payload.dosage,
        "times": payload.times,
        "notes": payload.notes or "",
        "active": payload.active,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.reminders.insert_one(doc)
    doc.pop("_id", None)
    return ReminderOut(**doc)


@api_router.get("/reminders", response_model=List[ReminderOut])
async def list_reminders(user: dict = Depends(get_current_user)):
    docs = await db.reminders.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [ReminderOut(**d) for d in docs]


@api_router.patch("/reminders/{rid}/toggle", response_model=ReminderOut)
async def toggle_reminder(rid: str, user: dict = Depends(get_current_user)):
    doc = await db.reminders.find_one({"id": rid, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Reminder not found")
    new_active = not doc.get("active", True)
    await db.reminders.update_one({"id": rid}, {"$set": {"active": new_active}})
    doc["active"] = new_active
    return ReminderOut(**doc)


@api_router.delete("/reminders/{rid}")
async def delete_reminder(rid: str, user: dict = Depends(get_current_user)):
    res = await db.reminders.delete_one({"id": rid, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Reminder not found")
    return {"ok": True}


# ---------------- App setup ----------------
@app.on_event("startup")
async def setup_indexes():
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("user_id", unique=True)
        await db.users.create_index("referral_code", unique=True, sparse=True)
        await db.user_sessions.create_index("session_token", unique=True)
        await db.user_sessions.create_index("user_id")
        await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
        await db.reports.create_index([("user_id", 1), ("created_at", -1)])
        await db.reminders.create_index([("user_id", 1), ("created_at", -1)])
    except Exception as e:
        logger.warning(f"Index creation issue: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
