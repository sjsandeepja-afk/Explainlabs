import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  FlatList,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "@/src/theme";
import { LANGUAGES, LanguageOption } from "@/src/i18n/languages";
import { useLanguage, useT } from "@/src/i18n/LanguageContext";

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect?: (lang: LanguageOption) => void;
};

export default function LanguagePicker({ visible, onClose, onSelect }: Props) {
  const { language, setLanguage } = useLanguage();
  const [q, setQ] = useState("");
  const t = useT();

  const filtered = useMemo(() => {
    const norm = q.trim().toLowerCase();
    if (!norm) return LANGUAGES;
    return LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(norm) ||
        l.native.toLowerCase().includes(norm) ||
        l.code.toLowerCase().includes(norm)
    );
  }, [q]);

  const handleSelect = async (lang: LanguageOption) => {
    await setLanguage(lang);
    onSelect?.(lang);
    setQ("");
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={styles.root}>
        <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
          <View style={styles.header}>
            <Pressable onPress={onClose} style={styles.closeBtn} testID="close-language-picker">
              <Ionicons name="close" size={22} color={theme.colors.onSurface} />
            </Pressable>
            <Text style={styles.title}>{t("change_language")}</Text>
            <View style={{ width: 36 }} />
          </View>

          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={theme.colors.onSurfaceTertiary} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t("search_language")}
              placeholderTextColor={theme.colors.onSurfaceTertiary}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              testID="language-search-input"
            />
            {q ? (
              <Pressable onPress={() => setQ("")} testID="clear-language-search">
                <Ionicons name="close-circle" size={18} color={theme.colors.onSurfaceTertiary} />
              </Pressable>
            ) : null}
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.code}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item }) => {
              const active = item.code === language.code;
              return (
                <Pressable
                  onPress={() => handleSelect(item)}
                  style={[styles.row, active && styles.rowActive]}
                  testID={`lang-row-${item.code}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowNative, active && styles.activeText]}>{item.native}</Text>
                    <Text style={[styles.rowName, active && { color: theme.colors.onBrand, opacity: 0.85 }]}>
                      {item.name}
                    </Text>
                  </View>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={22} color={theme.colors.onBrand} />
                  ) : (
                    <Text style={styles.code}>{item.code}</Text>
                  )}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="globe-outline" size={36} color={theme.colors.onSurfaceTertiary} />
                <Text style={styles.emptyText}>No language matches</Text>
              </View>
            }
          />
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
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
  title: { fontSize: theme.typography.lg, fontWeight: "700", color: theme.colors.onSurface },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    height: 48,
  },
  searchInput: { flex: 1, color: theme.colors.onSurface, fontSize: theme.typography.lg },
  list: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    marginBottom: theme.spacing.sm,
    minHeight: 56,
  },
  rowActive: { backgroundColor: theme.colors.brand },
  rowNative: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  rowName: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  activeText: { color: theme.colors.onBrand },
  code: {
    fontSize: theme.typography.sm,
    color: theme.colors.onSurfaceTertiary,
    fontFamily: "monospace",
    textTransform: "uppercase",
  },
  empty: { alignItems: "center", paddingVertical: theme.spacing["2xl"], gap: theme.spacing.sm },
  emptyText: { color: theme.colors.onSurfaceSecondary, fontSize: theme.typography.base },
});
