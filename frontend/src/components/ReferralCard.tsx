import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ActivityIndicator,
  Share,
  Platform,
  Clipboard as RNClipboard,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";

type BillingStatus = {
  referral_code?: string | null;
  referrals_redeemed?: number;
  paid_credits: number;
};

type Props = {
  onCreditEarned?: () => void;
};

export default function ReferralCard({ onCreditEarned }: Props) {
  const { token } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = async () => {
    if (!token) return;
    const r = await api("/api/billing/status", token);
    if (r.ok) setStatus(await r.json());
  };
  useEffect(() => { load(); }, [token]);

  const copyCode = () => {
    if (!status?.referral_code) return;
    try {
      // @ts-ignore - Clipboard from RN still works
      RNClipboard.setString(status.referral_code);
      setMsg({ kind: "ok", text: "Code copied" });
      setTimeout(() => setMsg(null), 1500);
    } catch {}
  };

  const shareCode = async () => {
    if (!status?.referral_code) return;
    const text = `Try ExplainReports — AI explains your prescriptions & lab reports in your language. Use my code ${status.referral_code} to get 1 free scan! 📄✨`;
    try {
      if (Platform.OS === "web") {
        // @ts-ignore
        if (globalThis.navigator?.share) await globalThis.navigator.share({ text });
        else copyCode();
      } else {
        await Share.share({ message: text });
      }
    } catch {}
  };

  const redeem = async () => {
    setMsg(null);
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setRedeeming(true);
    try {
      const r = await api("/api/referral/redeem", token, {
        method: "POST",
        body: JSON.stringify({ code: trimmed }),
      });
      const data = await r.json();
      if (!r.ok) {
        setMsg({ kind: "err", text: data?.detail || "Could not redeem code" });
        return;
      }
      setMsg({ kind: "ok", text: "🎉 +1 free scan added!" });
      setCode("");
      setStatus(data);
      onCreditEarned?.();
    } finally {
      setRedeeming(false);
    }
  };

  const alreadyRedeemed = msg?.kind === "ok" && msg.text.includes("free scan");

  return (
    <View style={styles.card} testID="referral-card">
      <View style={styles.head}>
        <View style={styles.iconBox}>
          <Ionicons name="gift" size={20} color={theme.colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Invite & earn</Text>
          <Text style={styles.sub}>
            Share your code — both you and your friend get +1 free scan
          </Text>
        </View>
      </View>

      {/* Your code */}
      <View style={styles.codeRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Your code</Text>
          <Text style={styles.codeText} selectable testID="my-referral-code">
            {status?.referral_code || "------"}
          </Text>
          {(status?.referrals_redeemed || 0) > 0 ? (
            <Text style={styles.subtle}>
              🎁 {status?.referrals_redeemed} friend{status?.referrals_redeemed === 1 ? "" : "s"} joined using your code
            </Text>
          ) : null}
        </View>
        <Pressable onPress={copyCode} style={styles.smallBtn} testID="copy-ref-btn">
          <Ionicons name="copy-outline" size={18} color={theme.colors.brand} />
        </Pressable>
        <Pressable onPress={shareCode} style={[styles.smallBtn, styles.shareBtn]} testID="share-ref-btn">
          <Ionicons name="share-social" size={18} color={theme.colors.onBrand} />
        </Pressable>
      </View>

      <View style={styles.divider} />

      {/* Redeem */}
      <Text style={styles.label}>Have a code from a friend?</Text>
      <View style={styles.redeemRow}>
        <TextInput
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          placeholder="ABCD23"
          placeholderTextColor={theme.colors.onSurfaceTertiary}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          style={styles.codeInput}
          testID="redeem-code-input"
        />
        <Pressable
          onPress={redeem}
          disabled={redeeming || code.length < 4 || alreadyRedeemed}
          style={[
            styles.redeemBtn,
            (redeeming || code.length < 4 || alreadyRedeemed) && { opacity: 0.5 },
          ]}
          testID="redeem-btn"
        >
          {redeeming ? (
            <ActivityIndicator color={theme.colors.onBrand} />
          ) : (
            <Text style={styles.redeemText}>Redeem</Text>
          )}
        </Pressable>
      </View>

      {msg ? (
        <Text style={[styles.msg, msg.kind === "ok" ? styles.msgOk : styles.msgErr]}>
          {msg.text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  head: { flexDirection: "row", gap: theme.spacing.md, alignItems: "flex-start", marginBottom: theme.spacing.md },
  iconBox: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  title: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  sub: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2, lineHeight: 18 },
  codeRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.sm },
  label: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginBottom: 4 },
  codeText: {
    fontSize: theme.typography["2xl"],
    fontWeight: "700",
    color: theme.colors.brand,
    fontFamily: "monospace",
    letterSpacing: 3,
  },
  subtle: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  smallBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: "center", justifyContent: "center",
  },
  shareBtn: { backgroundColor: theme.colors.brand },
  divider: { height: 1, backgroundColor: theme.colors.border, marginVertical: theme.spacing.lg },
  redeemRow: { flexDirection: "row", gap: theme.spacing.sm, alignItems: "stretch" },
  codeInput: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    fontSize: theme.typography.xl,
    fontFamily: "monospace",
    letterSpacing: 4,
    color: theme.colors.onSurface,
    textAlign: "center",
    minHeight: 48,
  },
  redeemBtn: {
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.md,
    justifyContent: "center",
    minWidth: 90,
  },
  redeemText: { color: theme.colors.onBrand, fontWeight: "700", fontSize: theme.typography.lg },
  msg: { marginTop: theme.spacing.sm, fontSize: theme.typography.base, textAlign: "center" },
  msgOk: { color: theme.colors.success },
  msgErr: { color: theme.colors.error },
});
