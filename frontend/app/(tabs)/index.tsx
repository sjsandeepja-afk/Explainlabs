import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";

const HERO_BG =
  "https://images.unsplash.com/photo-1578016981482-d4dd3db297b1?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NTYxODF8MHwxfHNlYXJjaHwxfHxtZWRpY2FsJTIwZG9jdW1lbnQlMjBtaW5pbWFsaXN0JTIwcGhvdG98ZW58MHx8fHwxNzgxNTA5NDE4fDA&ixlib=rb-4.1.0&q=85";

type Report = {
  id: string;
  title: string;
  created_at: string;
  analyses: Record<string, any>;
};

type Reminder = {
  id: string;
  medicine_name: string;
  dosage: string;
  times: string[];
  active: boolean;
};

export default function Dashboard() {
  const { user, token } = useAuth();
  const router = useRouter();
  useBreakpoint(); // re-render on rotation / fold
  const [reports, setReports] = useState<Report[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [r1, r2] = await Promise.all([
        api("/api/reports", token),
        api("/api/reminders", token),
      ]);
      if (r1.ok) setReports(await r1.json());
      if (r2.ok) setReminders(await r2.json());
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    load();
  }, [load]);

  const activeReminders = reminders.filter((r) => r.active);

  return (
    <View style={styles.container} testID="dashboard-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
        <View style={styles.header}>
          <View>
            <Text style={styles.greet}>Namaste 🙏</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.name?.split(" ")[0] || "User"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/(tabs)/profile")}
            style={styles.avatarWrap}
            testID="profile-shortcut"
          >
            {user?.picture ? (
              <Image source={{ uri: user.picture }} style={styles.avatar} contentFit="cover" />
            ) : (
              <Ionicons name="person" size={22} color={theme.colors.brand} />
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={theme.colors.brand}
            />
          }
        >
          {/* Hero upload card */}
          <Pressable
            onPress={() => router.push("/upload")}
            style={styles.heroCard}
            testID="upload-hero-card"
          >
            <Image source={{ uri: HERO_BG }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient
              colors={["rgba(46,90,68,0.35)", "rgba(46,90,68,0.95)"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.heroInner}>
              <View style={styles.heroIcon}>
                <Ionicons name="scan" size={26} color={theme.colors.brand} />
              </View>
              <Text style={styles.heroTitle}>Upload Prescription{"\n"}or Lab Report</Text>
              <Text style={styles.heroSub}>AI samjhayega simple bhasha mein</Text>
              <View style={styles.heroCta}>
                <Text style={styles.heroCtaText}>Tap to start</Text>
                <Ionicons name="arrow-forward" size={16} color={theme.colors.brand} />
              </View>
            </View>
          </Pressable>

          {/* Today's medicines */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Today&apos;s Medicines</Text>
              <Pressable onPress={() => router.push("/(tabs)/reminders")} testID="see-all-reminders">
                <Text style={styles.linkText}>See all</Text>
              </Pressable>
            </View>
            {activeReminders.length === 0 ? (
              <View style={styles.emptyMini}>
                <Ionicons name="alarm-outline" size={20} color={theme.colors.onSurfaceTertiary} />
                <Text style={styles.emptyMiniText}>No medicines added yet</Text>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.spacing.md, paddingRight: theme.spacing.lg }}
              >
                {activeReminders.slice(0, 8).map((rem) => (
                  <View key={rem.id} style={styles.medCard}>
                    <View style={styles.medIcon}>
                      <Ionicons name="medkit" size={18} color={theme.colors.brand} />
                    </View>
                    <Text style={styles.medName} numberOfLines={1}>
                      {rem.medicine_name}
                    </Text>
                    <Text style={styles.medDose} numberOfLines={1}>
                      {rem.dosage}
                    </Text>
                    <Text style={styles.medTime}>
                      {rem.times.slice(0, 2).join(" • ")}
                      {rem.times.length > 2 ? " ..." : ""}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          {/* Recent reports */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Reports</Text>
              <Pressable onPress={() => router.push("/(tabs)/history")} testID="see-all-reports">
                <Text style={styles.linkText}>See all</Text>
              </Pressable>
            </View>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={theme.colors.brand} />
              </View>
            ) : reports.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="document-text-outline" size={36} color={theme.colors.onSurfaceTertiary} />
                <Text style={styles.emptyTitle}>No reports yet</Text>
                <Text style={styles.emptySub}>Upload your first prescription or lab report</Text>
              </View>
            ) : (
              reports.slice(0, 5).map((rep) => (
                <Pressable
                  key={rep.id}
                  onPress={() => router.push(`/report/${rep.id}` as any)}
                  style={styles.reportRow}
                  testID={`report-row-${rep.id}`}
                >
                  <View style={styles.reportIconBox}>
                    <Ionicons
                      name={(rep.analyses?.en?.document_type || Object.values(rep.analyses || {})[0]?.document_type) === "lab_report" ? "flask" : "document-text"}
                      size={20}
                      color={theme.colors.brand}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reportTitle} numberOfLines={1}>
                      {rep.title}
                    </Text>
                    <Text style={styles.reportSub} numberOfLines={2}>
                      {(rep.analyses?.en?.summary || Object.values(rep.analyses || {})[0]?.summary) || "No summary"}
                    </Text>
                    <Text style={styles.reportDate}>
                      {new Date(rep.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceTertiary} />
                </Pressable>
              ))
            )}
          </View>

          <View style={{ height: 96 }} />
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>

      <Pressable
        onPress={() => router.push("/upload")}
        style={styles.fab}
        testID="upload-fab"
      >
        <Ionicons name="add" size={26} color={theme.colors.onBrand} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.lg,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  greet: { color: theme.colors.onSurfaceSecondary, fontSize: theme.typography.base },
  userName: {
    color: theme.colors.onSurface,
    fontSize: theme.typography["2xl"],
    fontWeight: "700",
    marginTop: 2,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatar: { width: 44, height: 44 },
  scroll: { paddingHorizontal: theme.spacing.xl, paddingBottom: theme.spacing.xl },
  heroCard: {
    height: 180,
    minHeight: 180,
    borderRadius: theme.radius.lg,
    overflow: "hidden",
    marginBottom: theme.spacing.xl,
  },
  heroInner: { flex: 1, padding: theme.spacing.lg, justifyContent: "flex-end" },
  heroIcon: {
    position: "absolute",
    top: theme.spacing.lg,
    right: theme.spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: theme.colors.onBrand,
    fontSize: theme.typography["2xl"],
    fontWeight: "700",
    lineHeight: 30,
  },
  heroSub: { color: theme.colors.onBrand, opacity: 0.9, marginTop: 4, fontSize: theme.typography.base },
  heroCta: {
    marginTop: theme.spacing.md,
    alignSelf: "flex-start",
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heroCtaText: { color: theme.colors.brand, fontWeight: "600" },
  section: { marginBottom: theme.spacing.xl },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: theme.spacing.md,
  },
  sectionTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  linkText: { color: theme.colors.brand, fontSize: theme.typography.base, fontWeight: "600" },
  medCard: {
    width: 150,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    gap: 4,
  },
  medIcon: {
    width: 36,
    height: 36,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  medName: { color: theme.colors.onSurface, fontSize: theme.typography.lg, fontWeight: "600" },
  medDose: { color: theme.colors.onSurfaceSecondary, fontSize: theme.typography.sm },
  medTime: { color: theme.colors.brand, fontSize: theme.typography.sm, fontWeight: "600", marginTop: 4 },
  emptyMini: {
    flexDirection: "row",
    gap: theme.spacing.sm,
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
  },
  emptyMiniText: { color: theme.colors.onSurfaceSecondary },
  loadingBox: { padding: theme.spacing.xl, alignItems: "center" },
  emptyCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.xl,
    alignItems: "center",
    gap: theme.spacing.sm,
  },
  emptyTitle: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  emptySub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  reportRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  reportIconBox: {
    width: 40,
    height: 40,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  reportTitle: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  reportSub: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  reportDate: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceTertiary, marginTop: 4 },
  fab: {
    position: "absolute",
    right: theme.spacing.xl,
    bottom: 80,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
});
