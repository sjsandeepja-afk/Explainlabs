import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";

type Report = {
  id: string;
  title: string;
  created_at: string;
  mime_type: string;
  analyses: Record<string, any>;
};

export default function History() {
  const { token } = useAuth();
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "prescription" | "lab_report">("all");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api("/api/reports", token);
      if (res.ok) setReports(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const getAnalysis = (r: Report) => r.analyses?.en || Object.values(r.analyses || {})[0] || {};

  const filtered = reports.filter((r) => {
    if (filter === "all") return true;
    return getAnalysis(r).document_type === filter;
  });

  const filters: { key: typeof filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "prescription", label: "Prescriptions" },
    { key: "lab_report", label: "Lab Reports" },
  ];

  return (
    <View style={styles.container} testID="history-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
        <View style={styles.header}>
          <Text style={styles.title}>Your Reports</Text>
          <Text style={styles.subtitle}>{reports.length} saved</Text>
        </View>

        <View style={styles.chipRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipContent}
          >
            {filters.map((f) => {
              const active = filter === f.key;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setFilter(f.key)}
                  testID={`filter-${f.key}`}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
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
          ) : filtered.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={48} color={theme.colors.onSurfaceTertiary} />
              <Text style={styles.emptyTitle}>No reports here</Text>
              <Text style={styles.emptySub}>Upload a prescription or lab report to get started</Text>
              <Pressable
                onPress={() => router.push("/upload")}
                style={styles.uploadBtn}
                testID="empty-upload-btn"
              >
                <Ionicons name="cloud-upload" size={18} color={theme.colors.onBrand} />
                <Text style={styles.uploadBtnText}>Upload Report</Text>
              </Pressable>
            </View>
          ) : (
            filtered.map((rep) => {
              const a = getAnalysis(rep);
              return (
                <Pressable
                  key={rep.id}
                  onPress={() => router.push(`/report/${rep.id}` as any)}
                  style={styles.row}
                  testID={`history-row-${rep.id}`}
                >
                  <View style={styles.iconBox}>
                    <Ionicons
                      name={a.document_type === "lab_report" ? "flask" : "document-text"}
                      size={22}
                      color={theme.colors.brand}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{rep.title}</Text>
                    <Text style={styles.rowSub} numberOfLines={2}>
                      {a.summary || "Tap to view details"}
                    </Text>
                    <View style={styles.rowMeta}>
                      <Text style={styles.rowDate}>
                        {new Date(rep.created_at).toLocaleDateString(undefined, {
                          month: "short", day: "numeric", year: "numeric",
                        })}
                      </Text>
                      {a.medicines?.length ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{a.medicines.length} medicines</Text>
                        </View>
                      ) : null}
                      {a.lab_values?.length ? (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{a.lab_values.length} values</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={theme.colors.onSurfaceTertiary} />
                </Pressable>
              );
            })
          )}
          <View style={{ height: 80 }} />
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.md },
  title: { fontSize: theme.typography["3xl"], fontWeight: "700", color: theme.colors.onSurface },
  subtitle: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  chipRow: { height: 56, justifyContent: "center" },
  chipContent: { paddingHorizontal: theme.spacing.xl, gap: theme.spacing.sm, alignItems: "center" },
  chip: {
    height: 36,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  chipActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  chipText: { color: theme.colors.onSurfaceSecondary, fontSize: theme.typography.base, fontWeight: "600" },
  chipTextActive: { color: theme.colors.onBrand },
  scroll: { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md },
  empty: { alignItems: "center", paddingVertical: theme.spacing["3xl"], gap: theme.spacing.sm },
  emptyTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface, marginTop: 8 },
  emptySub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  uploadBtn: {
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  uploadBtnText: { color: theme.colors.onBrand, fontWeight: "600", fontSize: theme.typography.lg },
  row: {
    flexDirection: "row",
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.sm,
    alignItems: "center",
  },
  iconBox: {
    width: 44, height: 44, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  rowTitle: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  rowSub: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  rowMeta: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: 6, flexWrap: "wrap" },
  rowDate: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceTertiary },
  badge: {
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: theme.radius.pill,
  },
  badgeText: { fontSize: 11, color: theme.colors.onBrandTertiary, fontWeight: "600" },
});
