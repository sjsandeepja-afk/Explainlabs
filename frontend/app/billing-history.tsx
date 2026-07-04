import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";

type Order = {
  id: string;
  plan: "scan" | "monthly";
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | string;
  txn_ref: string;
  utr?: string;
  created_at: string;
  paid_at?: string;
};

export default function BillingHistory() {
  const router = useRouter();
  const { token } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const r = await api("/api/billing/orders", token);
      if (r.ok) setOrders(await r.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const statusColor = (s: string) =>
    s === "paid" ? theme.colors.success : s === "pending" ? theme.colors.warning : theme.colors.error;
  const statusIcon = (s: string) =>
    s === "paid" ? "checkmark-circle" : s === "pending" ? "time" : "close-circle";

  return (
    <View style={styles.container} testID="billing-history-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={theme.colors.onSurface} />
          </Pressable>
          <Text style={styles.headerTitle}>Billing History</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); load(); }}
              tintColor={theme.colors.brand}
            />
          }
        >
          {loading ? (
            <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 32 }} />
          ) : orders.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="receipt-outline" size={48} color={theme.colors.onSurfaceTertiary} />
              <Text style={styles.emptyTitle}>No transactions yet</Text>
              <Text style={styles.emptySub}>Your payment history will appear here</Text>
            </View>
          ) : (
            orders.map((o) => (
              <View key={o.id} style={styles.card} testID={`order-${o.id}`}>
                <View style={styles.cardHead}>
                  <View style={styles.iconBox}>
                    <Ionicons
                      name={o.plan === "monthly" ? "infinite" : "scan"}
                      size={20}
                      color={theme.colors.brand}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>
                      {o.plan === "monthly" ? "Monthly subscription" : "Scan credit"}
                    </Text>
                    <Text style={styles.date}>
                      {new Date(o.created_at).toLocaleString(undefined, {
                        year: "numeric", month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </Text>
                  </View>
                  <View style={styles.amountWrap}>
                    <Text style={styles.amount}>₹{o.amount}</Text>
                    <View
                      style={[
                        styles.statusChip,
                        { borderColor: statusColor(o.status), backgroundColor: statusColor(o.status) + "1A" },
                      ]}
                    >
                      <Ionicons name={statusIcon(o.status) as any} size={12} color={statusColor(o.status)} />
                      <Text style={[styles.statusText, { color: statusColor(o.status) }]}>
                        {o.status}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.meta}>
                  <Text style={styles.metaText}>Ref: {o.txn_ref}</Text>
                  {o.utr ? <Text style={styles.metaText}>UTR: {o.utr}</Text> : null}
                </View>
              </View>
            ))
          )}
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: "center", justifyContent: "center",
  },
  headerTitle: { flex: 1, fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface, textAlign: "center" },
  scroll: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  empty: { alignItems: "center", paddingVertical: theme.spacing["2xl"], gap: theme.spacing.sm },
  emptyTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface, marginTop: 8 },
  emptySub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  cardHead: { flexDirection: "row", gap: theme.spacing.md, alignItems: "center" },
  iconBox: {
    width: 40, height: 40, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  title: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  date: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  amountWrap: { alignItems: "flex-end" },
  amount: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  statusChip: {
    marginTop: 4,
    flexDirection: "row", alignItems: "center", gap: 3,
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: theme.radius.pill, borderWidth: 1,
  },
  statusText: { fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  meta: { marginTop: theme.spacing.sm, paddingTop: theme.spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, gap: 2 },
  metaText: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, fontFamily: "monospace" },
});
