import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import LanguagePicker from "@/src/components/LanguagePicker";
import ReferralCard from "@/src/components/ReferralCard";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";

type BillingStatus = {
  free_used: number;
  free_total: number;
  paid_credits: number;
  subscription_until: string | null;
  is_subscribed: boolean;
  price_per_scan: number;
  price_monthly: number;
};

export default function Profile() {
  const { user, signOut, token } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const [showPicker, setShowPicker] = useState(false);
  const [status, setStatus] = useState<BillingStatus | null>(null);

  const loadBilling = useCallback(async () => {
    if (!token) return;
    const r = await api("/api/billing/status", token);
    if (r.ok) setStatus(await r.json());
  }, [token]);

  useFocusEffect(useCallback(() => { loadBilling(); }, [loadBilling]));
  useEffect(() => { loadBilling(); }, [loadBilling]);

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
  };

  return (
    <View style={styles.container} testID="profile-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Profile</Text>

          <View style={styles.card}>
            <View style={styles.avatarWrap}>
              {user?.picture ? (
                <Image source={{ uri: user.picture }} style={styles.avatar} contentFit="cover" />
              ) : (
                <Ionicons name="person" size={40} color={theme.colors.brand} />
              )}
            </View>
            <Text style={styles.userName}>{user?.name || "User"}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
          </View>

          {/* Billing card */}
          <Pressable
            onPress={() => router.push("/paywall")}
            style={[styles.billingCard, status?.is_subscribed && styles.billingActive]}
            testID="billing-card"
          >
            <View style={styles.billingHead}>
              <Ionicons
                name={status?.is_subscribed ? "sparkles" : "flash"}
                size={20}
                color={status?.is_subscribed ? theme.colors.onBrand : theme.colors.brand}
              />
              <Text style={[styles.billingTitle, status?.is_subscribed && { color: theme.colors.onBrand }]}>
                {status?.is_subscribed ? "Subscribed" : "ExplainReports Free"}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={status?.is_subscribed ? theme.colors.onBrand : theme.colors.onSurfaceTertiary} />
            </View>
            {status?.is_subscribed ? (
              <Text style={[styles.billingSub, { color: theme.colors.onBrand, opacity: 0.9 }]}>
                Unlimited scans until{" "}
                {status.subscription_until
                  ? new Date(status.subscription_until).toLocaleDateString(undefined, {
                      year: "numeric", month: "long", day: "numeric",
                    })
                  : ""}
              </Text>
            ) : (
              <>
                <Text style={styles.billingSub}>
                  {(status?.free_used || 0)}/{status?.free_total || 3} free used · {status?.paid_credits || 0} paid credits
                </Text>
                <Text style={styles.billingHint}>Tap to buy more or subscribe</Text>
              </>
            )}
          </Pressable>

          {/* Active device */}
          {user?.device_label || user?.session_started_at ? (
            <View style={styles.deviceCard}>
              <View style={styles.deviceIcon}>
                <Ionicons name="phone-portrait" size={18} color={theme.colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceTitle}>This device</Text>
                <Text style={styles.deviceSub}>
                  {user.device_label || "Unknown device"}
                  {user.session_started_at
                    ? ` · since ${new Date(user.session_started_at).toLocaleDateString(undefined, {
                        month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                      })}`
                    : ""}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Referral card */}
          <ReferralCard onCreditEarned={loadBilling} />

          <View style={styles.menu}>
            <MenuRow icon="document-text" label="My Reports" onPress={() => router.push("/(tabs)/history")} testID="menu-reports" />
            <MenuRow icon="alarm" label="Medicine Reminders" onPress={() => router.push("/(tabs)/reminders")} testID="menu-reminders" />
            <MenuRow icon="receipt" label="Billing History" onPress={() => router.push("/billing-history" as any)} testID="menu-billing" />
            <MenuRow icon="shield-checkmark" label="Privacy & Data" onPress={() => {}} testID="menu-privacy" />
            <MenuRow icon="information-circle" label="About ExplainReports" onPress={() => {}} testID="menu-about" />
          </View>

          <Pressable onPress={handleSignOut} style={styles.signOut} testID="signout-button">
            <Ionicons name="log-out-outline" size={20} color={theme.colors.error} />
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>

          <Text style={styles.disclaimer}>
            ExplainReports is an AI assistant and not a substitute for medical advice.{"\n"}
            Always consult your doctor for treatment decisions.
          </Text>
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>
      <LanguagePicker visible={showPicker} onClose={() => setShowPicker(false)} />
    </View>
  );
}

function MenuRow({ icon, label, onPress, testID }: { icon: any; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.row} testID={testID}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={theme.colors.brand} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xl },
  title: { fontSize: theme.typography["3xl"], fontWeight: "700", color: theme.colors.onSurface, marginBottom: theme.spacing.lg },
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.xl,
    alignItems: "center",
    marginBottom: theme.spacing.xl,
  },
  avatarWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
    marginBottom: theme.spacing.md,
    overflow: "hidden",
  },
  avatar: { width: 80, height: 80 },
  userName: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  userEmail: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  billingCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  billingActive: { backgroundColor: theme.colors.brand },
  billingHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  billingTitle: { flex: 1, fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  billingSub: { marginTop: 6, fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary },
  billingHint: { marginTop: 4, fontSize: theme.typography.sm, color: theme.colors.brand, fontWeight: "600" },
  deviceCard: {
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.lg,
  },
  deviceIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: theme.colors.surface,
    alignItems: "center", justifyContent: "center",
  },
  deviceTitle: { fontSize: theme.typography.base, fontWeight: "700", color: theme.colors.onBrandTertiary },
  deviceSub: { fontSize: theme.typography.sm, color: theme.colors.onBrandTertiary, marginTop: 2 },
  menu: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, overflow: "hidden", marginBottom: theme.spacing.lg },
  row: {
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border,
  },
  rowIcon: {
    width: 36, height: 36, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  rowLabel: { flex: 1, fontSize: theme.typography.lg, color: theme.colors.onSurface, fontWeight: "500" },
  rowSubLabel: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  signOut: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.md,
    backgroundColor: "#FFF1F1",
    borderRadius: theme.radius.md,
  },
  signOutText: { color: theme.colors.error, fontSize: theme.typography.lg, fontWeight: "600" },
  disclaimer: {
    marginTop: theme.spacing.xl,
    fontSize: theme.typography.sm,
    color: theme.colors.onSurfaceTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
});
