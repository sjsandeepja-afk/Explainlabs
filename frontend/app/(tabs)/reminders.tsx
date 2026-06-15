import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Switch,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";

type Reminder = {
  id: string;
  medicine_name: string;
  dosage: string;
  times: string[];
  notes?: string;
  active: boolean;
};

const DEFAULT_TIMES = ["08:00", "14:00", "20:00"];

export default function Reminders() {
  const { token } = useAuth();
  const [items, setItems] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  // form
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [times, setTimes] = useState<string[]>(["08:00"]);
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const r = await api("/api/reminders", token);
      if (r.ok) setItems(await r.json());
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resetForm = () => {
    setName(""); setDosage(""); setTimes(["08:00"]); setNotes("");
  };

  const save = async () => {
    if (!name.trim() || !dosage.trim() || times.length === 0) return;
    setSaving(true);
    try {
      const res = await api("/api/reminders", token, {
        method: "POST",
        body: JSON.stringify({
          medicine_name: name.trim(),
          dosage: dosage.trim(),
          times,
          notes,
          active: true,
        }),
      });
      if (res.ok) {
        resetForm();
        setShowAdd(false);
        load();
      }
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (id: string) => {
    await api(`/api/reminders/${id}/toggle`, token, { method: "PATCH" });
    load();
  };

  const remove = async (id: string) => {
    await api(`/api/reminders/${id}`, token, { method: "DELETE" });
    load();
  };

  return (
    <View style={styles.container} testID="reminders-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Reminders</Text>
            <Text style={styles.subtitle}>{items.length} medicines</Text>
          </View>
          <Pressable
            onPress={() => setShowAdd(true)}
            style={styles.addBtn}
            testID="add-reminder-btn"
          >
            <Ionicons name="add" size={20} color={theme.colors.onBrand} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {loading ? (
            <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 32 }} />
          ) : items.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="alarm-outline" size={48} color={theme.colors.onSurfaceTertiary} />
              <Text style={styles.emptyTitle}>No reminders yet</Text>
              <Text style={styles.emptySub}>Add medicines so you never miss a dose</Text>
            </View>
          ) : (
            items.map((rem) => (
              <View key={rem.id} style={styles.card} testID={`reminder-card-${rem.id}`}>
                <View style={styles.cardLeft}>
                  <View style={[styles.iconBox, !rem.active && { opacity: 0.4 }]}>
                    <Ionicons name="medkit" size={20} color={theme.colors.brand} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.medName, !rem.active && styles.inactive]} numberOfLines={1}>
                      {rem.medicine_name}
                    </Text>
                    <Text style={styles.medDose}>{rem.dosage}</Text>
                    <View style={styles.timesRow}>
                      {rem.times.map((t, idx) => (
                        <View key={idx} style={styles.timeChip}>
                          <Ionicons name="time-outline" size={12} color={theme.colors.brand} />
                          <Text style={styles.timeText}>{t}</Text>
                        </View>
                      ))}
                    </View>
                    {rem.notes ? <Text style={styles.notes}>{rem.notes}</Text> : null}
                  </View>
                </View>
                <View style={styles.cardActions}>
                  <Switch
                    value={rem.active}
                    onValueChange={() => toggle(rem.id)}
                    trackColor={{ true: theme.colors.brand, false: theme.colors.borderStrong }}
                    thumbColor="#fff"
                    testID={`toggle-${rem.id}`}
                  />
                  <Pressable onPress={() => remove(rem.id)} testID={`delete-${rem.id}`}>
                    <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
                  </Pressable>
                </View>
              </View>
            ))
          )}
          <View style={{ height: 80 }} />
        </ScrollView>
      </SafeAreaView>

      <Modal visible={showAdd} transparent animationType="slide" onRequestClose={() => setShowAdd(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalRoot}
        >
          <Pressable style={styles.backdrop} onPress={() => setShowAdd(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Add Medicine Reminder</Text>

            <Text style={styles.label}>Medicine name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Paracetamol"
              placeholderTextColor={theme.colors.onSurfaceTertiary}
              style={styles.input}
              testID="med-name-input"
            />

            <Text style={styles.label}>Dosage</Text>
            <TextInput
              value={dosage}
              onChangeText={setDosage}
              placeholder="e.g. 1 tablet, 500mg"
              placeholderTextColor={theme.colors.onSurfaceTertiary}
              style={styles.input}
              testID="med-dose-input"
            />

            <Text style={styles.label}>Times</Text>
            <View style={styles.timeQuick}>
              {DEFAULT_TIMES.map((t) => {
                const active = times.includes(t);
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      setTimes(
                        active ? times.filter((x) => x !== t) : [...times, t].sort()
                      );
                    }}
                    style={[styles.timePick, active && styles.timePickActive]}
                    testID={`time-${t}`}
                  >
                    <Text style={[styles.timePickText, active && styles.timePickTextActive]}>
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Notes (optional)</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="e.g. After meals"
              placeholderTextColor={theme.colors.onSurfaceTertiary}
              style={[styles.input, { height: 60 }]}
              multiline
              testID="med-notes-input"
            />

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => { setShowAdd(false); resetForm(); }}
                style={[styles.btn, styles.btnGhost]}
                testID="cancel-reminder"
              >
                <Text style={styles.btnGhostText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={save}
                disabled={saving || !name.trim() || !dosage.trim()}
                style={[
                  styles.btn,
                  styles.btnPrimary,
                  (saving || !name.trim() || !dosage.trim()) && { opacity: 0.5 },
                ]}
                testID="save-reminder"
              >
                {saving ? (
                  <ActivityIndicator color={theme.colors.onBrand} />
                ) : (
                  <Text style={styles.btnPrimaryText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    alignItems: "flex-end",
  },
  title: { fontSize: theme.typography["3xl"], fontWeight: "700", color: theme.colors.onSurface },
  subtitle: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary },
  addBtn: {
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
  },
  addBtnText: { color: theme.colors.onBrand, fontWeight: "600" },
  scroll: { paddingHorizontal: theme.spacing.xl },
  empty: { alignItems: "center", paddingVertical: theme.spacing["3xl"], gap: theme.spacing.sm },
  emptyTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  emptySub: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, textAlign: "center" },
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
  },
  cardLeft: { flex: 1, flexDirection: "row", gap: theme.spacing.md, alignItems: "flex-start" },
  iconBox: {
    width: 44, height: 44, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  medName: { fontSize: theme.typography.lg, fontWeight: "600", color: theme.colors.onSurface },
  medDose: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  inactive: { textDecorationLine: "line-through", opacity: 0.5 },
  timesRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  timeChip: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  timeText: { fontSize: theme.typography.sm, color: theme.colors.onBrandTertiary, fontWeight: "600" },
  notes: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceTertiary, marginTop: 6, fontStyle: "italic" },
  cardActions: { gap: theme.spacing.md, alignItems: "center" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    padding: theme.spacing.xl,
    paddingBottom: theme.spacing["2xl"],
  },
  sheetHandle: {
    alignSelf: "center", width: 40, height: 4, borderRadius: 2,
    backgroundColor: theme.colors.borderStrong, marginBottom: theme.spacing.md,
  },
  sheetTitle: {
    fontSize: theme.typography.xl, fontWeight: "700",
    color: theme.colors.onSurface, marginBottom: theme.spacing.md,
  },
  label: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: theme.spacing.md, marginBottom: 6 },
  input: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    fontSize: theme.typography.lg,
    color: theme.colors.onSurface,
    minHeight: 48,
  },
  timeQuick: { flexDirection: "row", gap: theme.spacing.sm, flexWrap: "wrap" },
  timePick: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  timePickActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  timePickText: { color: theme.colors.onSurface, fontWeight: "600" },
  timePickTextActive: { color: theme.colors.onBrand },
  sheetActions: { flexDirection: "row", gap: theme.spacing.md, marginTop: theme.spacing.xl },
  btn: { flex: 1, paddingVertical: 14, borderRadius: theme.radius.pill, alignItems: "center" },
  btnGhost: { backgroundColor: theme.colors.surfaceSecondary },
  btnPrimary: { backgroundColor: theme.colors.brand },
  btnGhostText: { color: theme.colors.onSurface, fontWeight: "600", fontSize: theme.typography.lg },
  btnPrimaryText: { color: theme.colors.onBrand, fontWeight: "600", fontSize: theme.typography.lg },
});
