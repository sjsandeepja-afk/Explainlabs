import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import { useLanguage, useT } from "@/src/i18n/LanguageContext";
import LanguagePicker from "@/src/components/LanguagePicker";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";

type Analysis = {
  document_type: string;
  title: string;
  summary: string;
  medicines: { name: string; dosage: string; timing: string; duration?: string; purpose: string }[];
  lab_values: { name: string; value: string; unit?: string; normal_range?: string; status: "normal" | "high" | "low"; meaning: string }[];
  recommendations: string[];
  warnings: string[];
};

type Report = {
  id: string;
  title: string;
  created_at: string;
  mime_type: string;
  analyses: Record<string, Analysis>;
  image_preview?: string;
};

type Tab = "summary" | "medicines" | "lab";

export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const { language } = useLanguage();
  const t = useT();

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [tab, setTab] = useState<Tab>("summary");
  const [showPicker, setShowPicker] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  // Load saved voice for current language
  useEffect(() => {
    (async () => {
      const v = await getSavedVoiceId(language.code);
      setVoiceId(v);
    })();
  }, [language.code]);

  // Stop speech when leaving the screen
  useEffect(() => {
    return () => {
      Speech.stop();
    };
  }, []);

  const loadReport = useCallback(async () => {
    if (!token || !id) return;
    try {
      const r = await api(`/api/reports/${id}`, token);
      if (r.ok) setReport(await r.json());
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  // Auto-translate if current language not yet generated
  useEffect(() => {
    if (!report) return;
    const lang = language.code.toLowerCase();
    if (report.analyses && report.analyses[lang]) return;
    // Need translation
    (async () => {
      setTranslating(true);
      try {
        const r = await api(`/api/reports/${id}/translate`, token, {
          method: "POST",
          body: JSON.stringify({ language: lang, language_name: language.name }),
        });
        if (r.ok) setReport(await r.json());
      } finally {
        setTranslating(false);
      }
    })();
  }, [report, language, token, id]);

  const handleDelete = async () => {
    if (!report) return;
    await api(`/api/reports/${report.id}`, token, { method: "DELETE" });
    router.back();
  };

  const langCode = language.code.toLowerCase();
  const analysis: Analysis | undefined =
    report?.analyses?.[langCode] || report?.analyses?.en || Object.values(report?.analyses || {})[0];

  // Build text for TTS based on current tab (must be before any early return)
  const speechText = useMemo(() => {
    if (!analysis) return "";
    const labelFor = (s: string) =>
      s === "high" ? t("high") : s === "low" ? t("low") : t("normal");
    if (tab === "summary") {
      const parts: string[] = [analysis.title || "", analysis.summary || ""];
      if (analysis.recommendations?.length) {
        parts.push(`${t("recommendations")}: ${analysis.recommendations.join(". ")}`);
      }
      if (analysis.warnings?.length) {
        parts.push(`${t("warnings")}: ${analysis.warnings.join(". ")}`);
      }
      return parts.filter(Boolean).join(". ");
    }
    if (tab === "medicines") {
      return (analysis.medicines || [])
        .map((m) => `${m.name}. ${t("dosage")} ${m.dosage}. ${t("timing")} ${m.timing}. ${m.purpose || ""}`)
        .join(". ");
    }
    return (analysis.lab_values || [])
      .map((lv) => `${lv.name}: ${lv.value} ${lv.unit || ""}. ${labelFor(lv.status)}. ${lv.meaning || ""}`)
      .join(". ");
  }, [analysis, tab, t]);

  const handleSpeak = async () => {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    if (!speechText.trim()) return;
    setSpeaking(true);
    Speech.speak(speechText, {
      language: language.code,
      pitch: 1.0,
      rate: 0.95,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brand} size="large" />
      </View>
    );
  }

  if (!report) {
    return (
      <View style={styles.center}>
        <Ionicons name="document-text-outline" size={48} color={theme.colors.onSurfaceTertiary} />
        <Text style={styles.errorTitle}>Report not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  if (!analysis) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brand} />
        <Text style={styles.errorTitle}>{t("translating")}</Text>
      </View>
    );
  }

  const statusColor = (s: string) => {
    if (s === "high") return theme.colors.error;
    if (s === "low") return theme.colors.warning;
    return theme.colors.success;
  };
  const statusLabel = (s: string) => {
    if (s === "high") return t("high");
    if (s === "low") return t("low");
    return t("normal");
  };

  return (
    <View style={styles.container} testID="report-detail-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="back-btn">
            <Ionicons name="chevron-back" size={22} color={theme.colors.onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>{analysis.title || report.title}</Text>
            <Text style={styles.headerDate}>
              {new Date(report.created_at).toLocaleDateString(undefined, {
                month: "short", day: "numeric", year: "numeric",
              })}
            </Text>
          </View>
          <Pressable onPress={handleShare} style={styles.iconBtn} disabled={sharing} testID="share-report-btn">
            <Ionicons
              name={sharing ? "hourglass-outline" : "share-outline"}
              size={20}
              color={theme.colors.brand}
            />
          </Pressable>
          <Pressable onPress={handleDelete} style={styles.iconBtn} testID="delete-report-btn">
            <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
          </Pressable>
        </View>

        {/* Language pill - tap to change */}
        <View style={styles.controlRow}>
          <Pressable
            onPress={() => setShowPicker(true)}
            style={styles.langPill}
            testID="report-language-pill"
          >
            <Ionicons name="language" size={16} color={theme.colors.brand} />
            <Text style={styles.langPillText} numberOfLines={1}>
              {language.native} <Text style={styles.langPillSubtle}>· {language.name}</Text>
            </Text>
            <Ionicons name="swap-horizontal" size={16} color={theme.colors.brand} />
          </Pressable>

          <Pressable
            onPress={handleSpeak}
            style={[styles.listenBtn, speaking && styles.listenBtnActive]}
            disabled={translating || !analysis}
            testID="listen-btn"
          >
            <Ionicons
              name={speaking ? "stop" : "volume-high"}
              size={18}
              color={speaking ? theme.colors.onBrand : theme.colors.brand}
            />
            <Text style={[styles.listenBtnText, speaking && { color: theme.colors.onBrand }]}>
              {speaking ? t("stop") : t("listen")}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowVoicePicker(true)}
            style={styles.voiceBtn}
            testID="voice-picker-btn"
          >
            <Ionicons name="mic" size={18} color={theme.colors.brand} />
          </Pressable>
        </View>

        {translating ? (
          <View style={styles.translatingBar}>
            <ActivityIndicator size="small" color={theme.colors.brand} />
            <Text style={styles.translatingText}>{t("translating")}</Text>
          </View>
        ) : null}

        {/* Segmented tab control */}
        <View style={styles.segmented}>
          {(["summary", "medicines", "lab"] as Tab[]).map((tb) => (
            <Pressable
              key={tb}
              onPress={() => setTab(tb)}
              style={[styles.segBtn, tab === tb && styles.segBtnActive]}
              testID={`seg-${tb}`}
            >
              <Text style={[styles.segText, tab === tb && styles.segTextActive]}>
                {tb === "summary" ? t("summary") : tb === "medicines" ? t("medicines") : t("lab_values")}
              </Text>
            </Pressable>
          ))}
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {tab === "summary" && (
            <View>
              {report.image_preview ? (
                <Image
                  source={{ uri: `data:${report.mime_type};base64,${report.image_preview}` }}
                  style={styles.preview}
                  contentFit="cover"
                />
              ) : null}

              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t("summary")}</Text>
                <Text style={styles.cardText}>{analysis.summary}</Text>
              </View>

              {analysis.warnings?.length > 0 && (
                <View style={styles.warningCard}>
                  <View style={styles.warnHead}>
                    <Ionicons name="warning" size={18} color={theme.colors.error} />
                    <Text style={styles.warnTitle}>{t("warnings")}</Text>
                  </View>
                  {analysis.warnings.map((w, i) => (
                    <Text key={i} style={styles.warnText}>• {w}</Text>
                  ))}
                </View>
              )}

              {analysis.recommendations?.length > 0 && (
                <View style={styles.recCard}>
                  <View style={styles.warnHead}>
                    <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
                    <Text style={[styles.warnTitle, { color: theme.colors.success }]}>{t("recommendations")}</Text>
                  </View>
                  {analysis.recommendations.map((r, i) => (
                    <Text key={i} style={styles.recText}>• {r}</Text>
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === "medicines" && (
            !analysis.medicines || analysis.medicines.length === 0 ? (
              <Text style={styles.emptyText}>{t("no_medicines")}</Text>
            ) : (
              analysis.medicines.map((m, i) => (
                <View key={i} style={styles.medCard}>
                  <View style={styles.medHead}>
                    <View style={styles.medIcon}>
                      <Ionicons name="medkit" size={20} color={theme.colors.brand} />
                    </View>
                    <Text style={styles.medName}>{m.name}</Text>
                  </View>
                  <KeyValue label={t("dosage")} value={m.dosage} />
                  <KeyValue label={t("timing")} value={m.timing} />
                  {m.duration ? <KeyValue label={t("duration")} value={m.duration} /> : null}
                  {m.purpose ? <KeyValue label={t("purpose")} value={m.purpose} /> : null}
                </View>
              ))
            )
          )}

          {tab === "lab" && (
            !analysis.lab_values || analysis.lab_values.length === 0 ? (
              <Text style={styles.emptyText}>{t("no_lab")}</Text>
            ) : (
              analysis.lab_values.map((lv, i) => (
                <View key={i} style={styles.labCard}>
                  <View style={styles.labRow}>
                    <Text style={styles.labName}>{lv.name}</Text>
                    <View style={[styles.statusBadge, { backgroundColor: statusColor(lv.status) + "22", borderColor: statusColor(lv.status) }]}>
                      <Text style={[styles.statusBadgeText, { color: statusColor(lv.status) }]}>
                        {statusLabel(lv.status)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.labValue}>
                    {lv.value} {lv.unit || ""}
                  </Text>
                  {lv.normal_range ? (
                    <Text style={styles.labRange}>{t("normal_range")}: {lv.normal_range}</Text>
                  ) : null}
                  {lv.meaning ? <Text style={styles.labMeaning}>{lv.meaning}</Text> : null}
                </View>
              ))
            )
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>

      <LanguagePicker visible={showPicker} onClose={() => setShowPicker(false)} />
      <VoicePicker
        visible={showVoicePicker}
        onClose={() => setShowVoicePicker(false)}
        languageCode={language.code}
        languageName={language.native}
        onSelect={(id) => setVoiceId(id)}
      />
    </View>
  );
}

function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={styles.kvValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  center: { flex: 1, backgroundColor: theme.colors.surface, alignItems: "center", justifyContent: "center", gap: 12 },
  errorTitle: { fontSize: theme.typography.lg, color: theme.colors.onSurface, fontWeight: "600" },
  backBtn: { backgroundColor: theme.colors.brand, paddingHorizontal: 24, paddingVertical: 10, borderRadius: theme.radius.pill },
  backBtnText: { color: theme.colors.onBrand, fontWeight: "600" },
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
  headerTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  headerDate: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary },
  langPill: {
    flex: 1,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
  },
  listenBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.pill,
    minWidth: 92,
    justifyContent: "center",
  },
  listenBtnActive: { backgroundColor: theme.colors.brand },
  listenBtnText: { fontSize: theme.typography.base, color: theme.colors.brand, fontWeight: "700" },
  voiceBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  langPillText: { flex: 1, fontSize: theme.typography.base, fontWeight: "600", color: theme.colors.onBrandTertiary },
  langPillSubtle: { fontWeight: "400", opacity: 0.7, fontSize: theme.typography.sm },
  translatingBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
  },
  translatingText: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary },
  segmented: {
    flexDirection: "row",
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: theme.radius.sm, alignItems: "center" },
  segBtnActive: { backgroundColor: theme.colors.surface },
  segText: { color: theme.colors.onSurfaceSecondary, fontWeight: "600", fontSize: theme.typography.base },
  segTextActive: { color: theme.colors.brand },
  scroll: { padding: theme.spacing.lg, gap: theme.spacing.md },
  preview: {
    width: "100%", height: 180,
    borderRadius: theme.radius.md, marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  cardTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface, marginBottom: 6 },
  cardText: { fontSize: theme.typography.lg, color: theme.colors.onSurface, lineHeight: 24 },
  warningCard: {
    backgroundColor: "#FFF1F1", borderRadius: theme.radius.md,
    padding: theme.spacing.lg, marginBottom: theme.spacing.md,
  },
  recCard: {
    backgroundColor: theme.colors.brandTertiary, borderRadius: theme.radius.md,
    padding: theme.spacing.lg, marginBottom: theme.spacing.md,
  },
  warnHead: { flexDirection: "row", gap: 6, alignItems: "center", marginBottom: 6 },
  warnTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.error },
  warnText: { color: theme.colors.error, fontSize: theme.typography.base, lineHeight: 20 },
  recText: { color: theme.colors.onBrandTertiary, fontSize: theme.typography.base, lineHeight: 20 },
  emptyText: { textAlign: "center", color: theme.colors.onSurfaceSecondary, padding: theme.spacing.xl },
  medCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  medHead: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md, marginBottom: theme.spacing.md },
  medIcon: {
    width: 40, height: 40, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  medName: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface, flex: 1 },
  kvRow: { flexDirection: "row", paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border },
  kvLabel: { width: 110, fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary },
  kvValue: { flex: 1, fontSize: theme.typography.base, color: theme.colors.onSurface, fontWeight: "500" },
  labCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  labRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  labName: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface, flex: 1, marginRight: 8 },
  labValue: { fontSize: theme.typography["2xl"], fontWeight: "700", color: theme.colors.onSurface, marginTop: 6 },
  labRange: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  labMeaning: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: theme.spacing.sm, lineHeight: 20 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.radius.pill, borderWidth: 1 },
  statusBadgeText: { fontSize: theme.typography.sm, fontWeight: "700" },
});
ifyContent: "space-between", alignItems: "center" },
  labName: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface, flex: 1, marginRight: 8 },
  labValue: { fontSize: theme.typography["2xl"], fontWeight: "700", color: theme.colors.onSurface, marginTop: 6 },
  labRange: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  labMeaning: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: theme.spacing.sm, lineHeight: 20 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.radius.pill, borderWidth: 1 },
  statusBadgeText: { fontSize: theme.typography.sm, fontWeight: "700" },
});
