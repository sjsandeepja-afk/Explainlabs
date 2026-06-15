import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  FlatList,
  ActivityIndicator,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Speech from "expo-speech";

import { theme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

const VOICE_PREF_KEY = "mediclear_voice_pref_v1"; // { [langCode]: voiceIdentifier }

type Voice = Speech.Voice;

type Props = {
  visible: boolean;
  onClose: () => void;
  languageCode: string;
  languageName: string;
  onSelect?: (voiceId: string | null) => void;
};

export default function VoicePicker({ visible, onClose, languageCode, languageName, onSelect }: Props) {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    (async () => {
      try {
        const all = await Speech.getAvailableVoicesAsync();
        setVoices(all || []);
        const prefs = await storage.getItem<string>(VOICE_PREF_KEY, "");
        if (prefs) {
          try {
            const parsed = JSON.parse(prefs);
            setSelectedId(parsed[languageCode] || null);
          } catch {}
        } else {
          setSelectedId(null);
        }
      } finally {
        setLoading(false);
      }
    })();
    return () => {
      Speech.stop();
      setPreviewingId(null);
    };
  }, [visible, languageCode]);

  // Filter voices by language code (BCP-47 prefix match: "en", "en-US", "en-GB" all match "en")
  const matching = useMemo(() => {
    const target = languageCode.toLowerCase().split("-")[0];
    return voices
      .filter((v) => v.language?.toLowerCase().split("-")[0] === target)
      .sort((a, b) => {
        // Prefer enhanced/premium quality first
        const qa = (a.quality || "").toLowerCase();
        const qb = (b.quality || "").toLowerCase();
        if (qa !== qb) return qa < qb ? 1 : -1;
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [voices, languageCode]);

  const sampleText = useMemo(() => {
    const samples: Record<string, string> = {
      en: "Hello, this is a preview of your selected voice.",
      hi: "नमस्ते, यह आपकी चुनी हुई आवाज़ का नमूना है।",
      es: "Hola, esta es una vista previa de la voz seleccionada.",
      fr: "Bonjour, ceci est un aperçu de la voix sélectionnée.",
      de: "Hallo, dies ist eine Vorschau der ausgewählten Stimme.",
      ta: "வணக்கம், இது தேர்ந்தெடுக்கப்பட்ட குரலின் முன்னோட்டம்.",
      ja: "こんにちは、これは選択した音声のプレビューです。",
      zh: "你好,这是所选声音的预览。",
      ar: "مرحبًا، هذه معاينة للصوت المحدد.",
      ru: "Здравствуйте, это предпросмотр выбранного голоса.",
      pt: "Olá, esta é uma prévia da voz selecionada.",
    };
    const base = languageCode.toLowerCase().split("-")[0];
    return samples[base] || "Hello, this is a voice preview.";
  }, [languageCode]);

  const preview = (voice: Voice) => {
    Speech.stop();
    setPreviewingId(voice.identifier);
    Speech.speak(sampleText, {
      language: voice.language,
      voice: voice.identifier,
      onDone: () => setPreviewingId(null),
      onStopped: () => setPreviewingId(null),
      onError: () => setPreviewingId(null),
    });
  };

  const pick = async (voiceId: string | null) => {
    setSelectedId(voiceId);
    const prefsRaw = await storage.getItem<string>(VOICE_PREF_KEY, "");
    let prefs: Record<string, string | null> = {};
    if (prefsRaw) {
      try { prefs = JSON.parse(prefsRaw); } catch {}
    }
    if (voiceId) prefs[languageCode] = voiceId;
    else delete prefs[languageCode];
    await storage.setItem(VOICE_PREF_KEY, JSON.stringify(prefs));
    onSelect?.(voiceId);
  };

  const handleClose = () => {
    Speech.stop();
    setPreviewingId(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose} transparent={false}>
      <View style={styles.root}>
        <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
          <View style={styles.header}>
            <Pressable onPress={handleClose} style={styles.closeBtn} testID="close-voice-picker">
              <Ionicons name="close" size={22} color={theme.colors.onSurface} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Voice</Text>
              <Text style={styles.subtitle}>{languageName}</Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.empty}>
              <ActivityIndicator color={theme.colors.brand} />
            </View>
          ) : matching.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="volume-mute" size={36} color={theme.colors.onSurfaceTertiary} />
              <Text style={styles.emptyTitle}>No voices installed</Text>
              <Text style={styles.emptyText}>
                {Platform.OS === "ios"
                  ? "Install voices in Settings → Accessibility → Spoken Content → Voices."
                  : "Install voices in Settings → System → Languages → Text-to-speech output."}
              </Text>
            </View>
          ) : (
            <FlatList
              data={matching}
              keyExtractor={(v) => v.identifier}
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                <Pressable
                  onPress={() => pick(null)}
                  style={[styles.row, selectedId === null && styles.rowActive]}
                  testID="voice-default"
                >
                  <View style={[styles.voiceIcon, selectedId === null && { backgroundColor: theme.colors.onBrand }]}>
                    <Ionicons name="sparkles" size={18} color={theme.colors.brand} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.voiceName, selectedId === null && { color: theme.colors.onBrand }]}>
                      System default
                    </Text>
                    <Text style={[styles.voiceMeta, selectedId === null && { color: theme.colors.onBrand, opacity: 0.85 }]}>
                      Let device pick the best voice
                    </Text>
                  </View>
                  {selectedId === null && <Ionicons name="checkmark-circle" size={22} color={theme.colors.onBrand} />}
                </Pressable>
              }
              renderItem={({ item }) => {
                const active = selectedId === item.identifier;
                const playing = previewingId === item.identifier;
                return (
                  <Pressable
                    onPress={() => pick(item.identifier)}
                    style={[styles.row, active && styles.rowActive]}
                    testID={`voice-row-${item.identifier}`}
                  >
                    <View style={[styles.voiceIcon, active && { backgroundColor: theme.colors.onBrand }]}>
                      <Ionicons name="mic" size={18} color={theme.colors.brand} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.voiceName, active && { color: theme.colors.onBrand }]} numberOfLines={1}>
                        {item.name || item.identifier}
                      </Text>
                      <Text style={[styles.voiceMeta, active && { color: theme.colors.onBrand, opacity: 0.85 }]}>
                        {item.language}
                        {item.quality ? ` · ${item.quality}` : ""}
                      </Text>
                    </View>
                    <Pressable
                      onPress={(e) => { e.stopPropagation?.(); preview(item); }}
                      hitSlop={8}
                      style={[styles.playBtn, active && { backgroundColor: "rgba(255,255,255,0.2)" }]}
                      testID={`voice-preview-${item.identifier}`}
                    >
                      <Ionicons
                        name={playing ? "stop" : "play"}
                        size={18}
                        color={active ? theme.colors.onBrand : theme.colors.brand}
                      />
                    </Pressable>
                  </Pressable>
                );
              }}
            />
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export async function getSavedVoiceId(languageCode: string): Promise<string | null> {
  const raw = await storage.getItem<string>(VOICE_PREF_KEY, "");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed[languageCode] || null;
  } catch {
    return null;
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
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
  title: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  subtitle: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary },
  list: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.sm,
    minHeight: 64,
  },
  rowActive: { backgroundColor: theme.colors.brand },
  voiceIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  voiceName: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  voiceMeta: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  playBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md, padding: theme.spacing.xl },
  emptyTitle: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  emptyText: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
});
