import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import LanguagePicker from "@/src/components/LanguagePicker";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";

export default function UploadModal() {
  const router = useRouter();
  const { token } = useAuth();
  const { language } = useLanguage();
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [showPicker, setShowPicker] = useState(false);

  const analyze = async (payload: { image_base64?: string; mime_type?: string; pdf_base64?: string; title?: string }) => {
    setAnalyzing(true);
    setError(null);
    setProgress(`AI is analyzing your report in ${language.native}...`);
    try {
      const res = await api("/api/reports/analyze", token, {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          language: language.code,
          language_name: language.name,
        }),
      });
      if (res.status === 402) {
        setAnalyzing(false);
        router.replace({ pathname: "/paywall", params: { reason: "out-of-credits" } } as any);
        return;
      }
      if (!res.ok) {
        const errBody = await res.text();
        console.warn("analyze failed", errBody);
        setError("Analysis failed. Try a clearer image.");
        setAnalyzing(false);
        return;
      }
      const data = await res.json();
      setAnalyzing(false);
      router.replace(`/report/${data.id}` as any);
    } catch (e) {
      console.warn(e);
      setError("Network error. Please try again.");
      setAnalyzing(false);
    }
  };

  const fromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError("Camera permission needed");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    await analyze({
      image_base64: asset.base64!,
      mime_type: asset.mimeType || "image/jpeg",
      title: "Camera Upload",
    });
  };

  const fromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Gallery permission needed");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.7,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    await analyze({
      image_base64: asset.base64!,
      mime_type: asset.mimeType || "image/jpeg",
      title: asset.fileName || "Gallery Upload",
    });
  };

  const fromPdf = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    try {
      // read base64
      const resp = await fetch(asset.uri);
      const blob = await resp.blob();
      const reader = new FileReader();
      const b64: string = await new Promise((resolve, reject) => {
        reader.onload = () => {
          const r = reader.result as string;
          // strip data:application/pdf;base64,
          const idx = r.indexOf(",");
          resolve(idx >= 0 ? r.slice(idx + 1) : r);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      await analyze({ pdf_base64: b64, title: asset.name || "PDF Report" });
    } catch (e) {
      console.warn(e);
      setError("Could not read the PDF");
    }
  };

  return (
    <View style={styles.container} testID="upload-modal">
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <ResponsiveContainer maxWidth={640}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.closeBtn} testID="close-upload">
            <Ionicons name="close" size={22} color={theme.colors.onSurface} />
          </Pressable>
          <Text style={styles.headerTitle}>Upload Report</Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Apni report kaise upload karna chahte hain?</Text>
          <Text style={styles.subtitle}>
            Make sure the text is clear and readable. Bright lighting helps the AI understand better.
          </Text>

          <Pressable
            onPress={() => setShowPicker(true)}
            style={styles.langPill}
            testID="upload-language-pill"
          >
            <Ionicons name="language" size={18} color={theme.colors.brand} />
            <View style={{ flex: 1 }}>
              <Text style={styles.langPillLabel}>Output language</Text>
              <Text style={styles.langPillValue}>
                {language.native} <Text style={styles.langPillCode}>· {language.name}</Text>
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceTertiary} />
          </Pressable>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="warning" size={18} color={theme.colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.options}>
            <OptionRow
              icon="camera"
              title="Take Photo"
              subtitle="Use your camera to snap the prescription"
              onPress={fromCamera}
              disabled={analyzing}
              testID="option-camera"
            />
            <OptionRow
              icon="images"
              title="Choose from Gallery"
              subtitle="Pick an existing photo of your report"
              onPress={fromGallery}
              disabled={analyzing}
              testID="option-gallery"
            />
            <OptionRow
              icon="document-attach"
              title="Upload PDF"
              subtitle="Select a PDF file from your device"
              onPress={fromPdf}
              disabled={analyzing}
              testID="option-pdf"
            />
          </View>

          <View style={styles.tips}>
            <Text style={styles.tipsTitle}>📋 Tips for best results</Text>
            <Text style={styles.tip}>• Lay the report on a flat surface</Text>
            <Text style={styles.tip}>• Make sure all text is in focus</Text>
            <Text style={styles.tip}>• Avoid shadows on the document</Text>
            <Text style={styles.tip}>• Crop to just the report if possible</Text>
          </View>
        </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>

      {analyzing ? (
        <View style={styles.overlay}>
          <View style={styles.overlayCard}>
            <ActivityIndicator size="large" color={theme.colors.brand} />
            <Text style={styles.overlayTitle}>Analyzing your report</Text>
            <Text style={styles.overlaySub}>{progress}</Text>
            <Text style={styles.overlayNote}>This usually takes 10-30 seconds</Text>
          </View>
        </View>
      ) : null}

      <LanguagePicker visible={showPicker} onClose={() => setShowPicker(false)} />
    </View>
  );
}

function OptionRow({
  icon, title, subtitle, onPress, disabled, testID,
}: {
  icon: any; title: string; subtitle: string; onPress: () => void; disabled?: boolean; testID?: string;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [
      styles.option, pressed && !disabled && { backgroundColor: theme.colors.brandTertiary },
      disabled && { opacity: 0.5 },
    ]} testID={testID}>
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={26} color={theme.colors.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={theme.colors.onSurfaceTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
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
  scroll: { paddingHorizontal: theme.spacing.xl, paddingVertical: theme.spacing.lg },
  title: { fontSize: theme.typography["2xl"], fontWeight: "700", color: theme.colors.onSurface, marginBottom: theme.spacing.sm },
  subtitle: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginBottom: theme.spacing.xl, lineHeight: 20 },
  langPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.xl,
  },
  langPillLabel: { fontSize: theme.typography.sm, color: theme.colors.onBrandTertiary, opacity: 0.7 },
  langPillValue: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onBrandTertiary, marginTop: 2 },
  langPillCode: { fontWeight: "400", opacity: 0.7, fontSize: theme.typography.sm },
  errorBox: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#FFF1F1", padding: theme.spacing.md,
    borderRadius: theme.radius.md, marginBottom: theme.spacing.lg,
  },
  errorText: { color: theme.colors.error, flex: 1 },
  options: { gap: theme.spacing.md, marginBottom: theme.spacing.xl },
  option: {
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    padding: theme.spacing.lg, backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg, minHeight: 80,
  },
  optionIcon: {
    width: 52, height: 52, borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  optionTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  optionSub: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  tips: {
    backgroundColor: theme.colors.brandTertiary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    gap: 6,
  },
  tipsTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onBrandTertiary, marginBottom: 4 },
  tip: { fontSize: theme.typography.base, color: theme.colors.onBrandTertiary },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(28,25,23,0.7)",
    alignItems: "center", justifyContent: "center",
    paddingHorizontal: theme.spacing.xl,
  },
  overlayCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing["2xl"],
    alignItems: "center",
    gap: theme.spacing.sm,
    width: "100%",
    maxWidth: 320,
  },
  overlayTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface, marginTop: theme.spacing.sm },
  overlaySub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  overlayNote: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceTertiary, marginTop: theme.spacing.sm },
});
