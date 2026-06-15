import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  ScrollView,
  TextInput,
  Linking,
  Platform,
  Clipboard as RNClipboard,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";
import { useBreakpoint } from "@/src/hooks/useBreakpoint";

type BillingStatus = {
  free_used: number;
  free_total: number;
  paid_credits: number;
  subscription_until: string | null;
  is_subscribed: boolean;
  can_analyze: boolean;
  price_per_scan: number;
  price_monthly: number;
  currency: string;
};

type Order = {
  id: string;
  plan: "scan" | "monthly";
  amount: number;
  currency: string;
  status: string;
  upi_uri: string;
  upi_id: string;
  merchant_name: string;
  txn_ref: string;
};

type Step = "plans" | "pay" | "done";

export default function Paywall() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reason?: string }>();
  const { token } = useAuth();
  const { width, shortest } = useBreakpoint();

  // Scale QR to ~55% of viewport's short edge, clamped 180-360
  const qrSize = Math.round(Math.max(180, Math.min(360, shortest * 0.55)));
  void width; // keep dep for re-render on resize

  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>("plans");
  const [creating, setCreating] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [utr, setUtr] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!token) return;
    const res = await api("/api/billing/status", token);
    if (res.ok) setStatus(await res.json());
    setLoading(false);
  }, [token]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const startPlan = async (plan: "scan" | "monthly") => {
    setErr(null);
    setCreating(true);
    try {
      const res = await api("/api/billing/orders", token, {
        method: "POST",
        body: JSON.stringify({ plan }),
      });
      if (!res.ok) {
        setErr("Could not create order. Please try again.");
        return;
      }
      const data = (await res.json()) as Order;
      setOrder(data);
      setStep("pay");
    } finally {
      setCreating(false);
    }
  };

  const openUpiApp = async () => {
    if (!order) return;
    try {
      const ok = await Linking.canOpenURL(order.upi_uri);
      if (ok) await Linking.openURL(order.upi_uri);
      else setErr("No UPI app found on this device.");
    } catch {
      setErr("Could not open UPI app.");
    }
  };

  const copyUpiId = () => {
    if (!order) return;
    try {
      // @ts-ignore - Clipboard from react-native is deprecated but still works on Android/iOS
      RNClipboard.setString(order.upi_id);
    } catch {}
  };

  const confirmPaid = async () => {
    if (!order) return;
    setErr(null);
    setConfirming(true);
    try {
      const res = await api(`/api/billing/orders/${order.id}/confirm`, token, {
        method: "POST",
        body: JSON.stringify({ utr: utr.trim() }),
      });
      if (!res.ok) {
        setErr("Could not confirm payment. Please try again.");
        return;
      }
      const newStatus = (await res.json()) as BillingStatus;
      setStatus(newStatus);
      setStep("done");
    } finally {
      setConfirming(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brand} />
      </View>
    );
  }

  const planCard = (
    plan: "scan" | "monthly",
    title: string,
    price: number,
    sub: string,
    icon: any,
    highlight = false
  ) => (
    <Pressable
      onPress={() => startPlan(plan)}
      disabled={creating}
      style={[styles.planCard, highlight && styles.planCardHighlight]}
      testID={`plan-${plan}`}
    >
      <View style={[styles.planIcon, highlight && { backgroundColor: theme.colors.onBrand }]}>
        <Ionicons name={icon} size={22} color={theme.colors.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.planTitle, highlight && { color: theme.colors.onBrand }]}>{title}</Text>
        <Text style={[styles.planSub, highlight && { color: theme.colors.onBrand, opacity: 0.85 }]}>
          {sub}
        </Text>
      </View>
      <View style={styles.priceWrap}>
        <Text style={[styles.priceMain, highlight && { color: theme.colors.onBrand }]}>₹{price}</Text>
        {plan === "monthly" ? (
          <Text style={[styles.priceUnit, highlight && { color: theme.colors.onBrand, opacity: 0.85 }]}>
            /month
          </Text>
        ) : null}
      </View>
    </Pressable>
  );

  return (
    <View style={styles.container} testID="paywall-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.closeBtn} testID="close-paywall">
            <Ionicons name="close" size={22} color={theme.colors.onSurface} />
          </Pressable>
          <Text style={styles.headerTitle}>
            {step === "plans" ? "Upgrade" : step === "pay" ? "Pay via UPI" : "Payment received"}
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <ResponsiveContainer maxWidth={560}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {step === "plans" && (
            <>
              {/* Quota status */}
              <View style={styles.quotaCard}>
                <Text style={styles.quotaTitle}>
                  {status?.is_subscribed ? "You're subscribed ✨" : "Your usage"}
                </Text>
                {status?.is_subscribed ? (
                  <Text style={styles.quotaSub}>
                    Unlimited scans until{" "}
                    {status.subscription_until
                      ? new Date(status.subscription_until).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })
                      : ""}
                  </Text>
                ) : (
                  <>
                    <Text style={styles.quotaSub}>
                      {(status?.free_used || 0)}/{status?.free_total || 3} free scans used ·{" "}
                      {status?.paid_credits || 0} paid credits left
                    </Text>
                    <View style={styles.bar}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${Math.min(
                              100,
                              ((status?.free_used || 0) / (status?.free_total || 3)) * 100
                            )}%`,
                          },
                        ]}
                      />
                    </View>
                  </>
                )}
              </View>

              {params.reason === "out-of-credits" ? (
                <View style={styles.banner}>
                  <Ionicons name="information-circle" size={18} color={theme.colors.warning} />
                  <Text style={styles.bannerText}>
                    Your 3 free scans are used. Buy more to keep using MediClear.
                  </Text>
                </View>
              ) : null}

              <Text style={styles.sectionTitle}>Choose a plan</Text>
              {planCard("scan", "Pay per scan", status?.price_per_scan || 5, "1 report analysis", "scan")}
              {planCard(
                "monthly",
                "Monthly subscription",
                status?.price_monthly || 49,
                "Unlimited scans for 30 days",
                "infinite",
                true
              )}

              <View style={styles.refundBox}>
                <Ionicons name="shield-checkmark" size={18} color={theme.colors.success} />
                <Text style={styles.refundText}>
                  If AI analysis fails, your credit is refunded automatically.
                </Text>
              </View>

              {err ? <Text style={styles.errorText}>{err}</Text> : null}
              {creating ? <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 12 }} /> : null}
            </>
          )}

          {step === "pay" && order && (
            <View>
              <Text style={styles.paySubtitle}>
                Scan this QR or tap the button to pay ₹{order.amount} via any UPI app
              </Text>

              <View style={styles.qrCard}>
                <View style={styles.qrInner}>
                  <QRCode
                    value={order.upi_uri}
                    size={qrSize}
                    color={theme.colors.onSurface}
                    backgroundColor="#FFFFFF"
                  />
                </View>
                <Text style={styles.amountText}>₹{order.amount}</Text>
                <Text style={styles.merchant}>{order.merchant_name}</Text>
              </View>

              <Pressable onPress={openUpiApp} style={styles.payBtn} testID="open-upi-btn">
                <Ionicons name="phone-portrait" size={20} color={theme.colors.onBrand} />
                <Text style={styles.payBtnText}>Open UPI app to pay</Text>
              </Pressable>

              <Pressable onPress={copyUpiId} style={styles.upiRow} testID="copy-upi-btn">
                <View style={{ flex: 1 }}>
                  <Text style={styles.upiLabel}>UPI ID</Text>
                  <Text style={styles.upiValue}>{order.upi_id}</Text>
                </View>
                <Ionicons name="copy-outline" size={20} color={theme.colors.brand} />
              </Pressable>

              <Text style={styles.refLabel}>Reference: {order.txn_ref}</Text>

              <View style={styles.divider} />

              <Text style={styles.label}>After paying, enter UPI Transaction ID (optional)</Text>
              <TextInput
                value={utr}
                onChangeText={setUtr}
                placeholder="e.g. 4231 0867 2345"
                placeholderTextColor={theme.colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="characters"
                testID="utr-input"
              />

              {err ? <Text style={styles.errorText}>{err}</Text> : null}

              <Pressable
                onPress={confirmPaid}
                disabled={confirming}
                style={[styles.confirmBtn, confirming && { opacity: 0.5 }]}
                testID="confirm-paid-btn"
              >
                {confirming ? (
                  <ActivityIndicator color={theme.colors.onBrand} />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.onBrand} />
                    <Text style={styles.payBtnText}>I have paid</Text>
                  </>
                )}
              </Pressable>

              <Text style={styles.fineprint}>
                Manual verification — your access unlocks instantly. We&apos;ll cross-check in our UPI
                history.
              </Text>
            </View>
          )}

          {step === "done" && (
            <View style={styles.doneWrap}>
              <View style={styles.doneIcon}>
                <Ionicons name="checkmark" size={36} color={theme.colors.onBrand} />
              </View>
              <Text style={styles.doneTitle}>Payment received 🎉</Text>
              <Text style={styles.doneSub}>
                {status?.is_subscribed
                  ? `You're subscribed until ${
                      status.subscription_until
                        ? new Date(status.subscription_until).toLocaleDateString()
                        : ""
                    }`
                  : `${status?.paid_credits || 0} scan credit${(status?.paid_credits || 0) === 1 ? "" : "s"} added`}
              </Text>
              <Pressable
                onPress={() => router.back()}
                style={styles.doneBtn}
                testID="done-btn"
              >
                <Text style={styles.payBtnText}>Start analyzing</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  closeBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  scroll: { padding: theme.spacing.xl, paddingBottom: theme.spacing["2xl"], gap: theme.spacing.md },
  quotaCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
  },
  quotaTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  quotaSub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: 4 },
  bar: { marginTop: 10, height: 8, borderRadius: 4, backgroundColor: theme.colors.surfaceTertiary, overflow: "hidden" },
  barFill: { height: 8, backgroundColor: theme.colors.brand },
  banner: {
    flexDirection: "row", gap: 8, alignItems: "flex-start",
    padding: theme.spacing.md,
    backgroundColor: "#FFF8E6", borderRadius: theme.radius.md,
  },
  bannerText: { flex: 1, color: theme.colors.onSurface, fontSize: theme.typography.base },
  sectionTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface, marginTop: theme.spacing.md },
  planCard: {
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  planCardHighlight: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  planIcon: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  planTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  planSub: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  priceWrap: { alignItems: "flex-end" },
  priceMain: { fontSize: theme.typography["2xl"], fontWeight: "700", color: theme.colors.onSurface },
  priceUnit: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary },
  refundBox: {
    flexDirection: "row", gap: 8, alignItems: "center",
    padding: theme.spacing.md, backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.md,
  },
  refundText: { flex: 1, color: theme.colors.onBrandTertiary, fontSize: theme.typography.base },
  paySubtitle: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginBottom: theme.spacing.md, textAlign: "center" },
  qrCard: {
    alignItems: "center",
    padding: theme.spacing.xl,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
  },
  qrInner: { padding: 16, backgroundColor: "#FFFFFF", borderRadius: theme.radius.md },
  amountText: { marginTop: theme.spacing.md, fontSize: theme.typography["3xl"], fontWeight: "700", color: theme.colors.onSurface },
  merchant: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary },
  payBtn: {
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.brand,
    paddingVertical: 14, borderRadius: theme.radius.pill,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  payBtnText: { color: theme.colors.onBrand, fontWeight: "700", fontSize: theme.typography.lg },
  upiRow: {
    marginTop: theme.spacing.md,
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    padding: theme.spacing.md, backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
  },
  upiLabel: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary },
  upiValue: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface, marginTop: 2 },
  refLabel: { marginTop: theme.spacing.sm, fontSize: theme.typography.sm, color: theme.colors.onSurfaceTertiary, textAlign: "center" },
  divider: { height: 1, backgroundColor: theme.colors.border, marginVertical: theme.spacing.lg },
  label: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginBottom: 6 },
  input: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    fontSize: theme.typography.lg,
    color: theme.colors.onSurface,
    minHeight: 48,
  },
  confirmBtn: {
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.brand,
    paddingVertical: 14, borderRadius: theme.radius.pill,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  fineprint: {
    marginTop: theme.spacing.md,
    fontSize: theme.typography.sm,
    color: theme.colors.onSurfaceTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
  doneWrap: { alignItems: "center", paddingVertical: theme.spacing["2xl"], gap: theme.spacing.sm },
  doneIcon: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: theme.colors.brand,
    alignItems: "center", justifyContent: "center",
    marginBottom: theme.spacing.md,
  },
  doneTitle: { fontSize: theme.typography["2xl"], fontWeight: "700", color: theme.colors.onSurface },
  doneSub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  doneBtn: {
    marginTop: theme.spacing.lg,
    backgroundColor: theme.colors.brand,
    paddingVertical: 14, paddingHorizontal: theme.spacing["2xl"],
    borderRadius: theme.radius.pill,
  },
  errorText: { color: theme.colors.error, fontSize: theme.typography.base, textAlign: "center", marginTop: theme.spacing.sm },
});
