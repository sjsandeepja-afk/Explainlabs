import React, { useCallback, useEffect, useState } from "react";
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
  Alert,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import DateTimePicker from "@react-native-community/datetimepicker";

import { theme } from "@/src/theme";
import { useAuth, api } from "@/src/auth/AuthContext";
import ResponsiveContainer from "@/src/components/ResponsiveContainer";
import {
  ensureNotificationPermission,
  scheduleReminderNotifications,
  cancelReminderNotifications,
  syncAllReminderNotifications,
} from "@/src/utils/notifications";

type Reminder = {
  id: string;
  medicine_name: string;
  dosage: string;
  times: string[];
  notes?: string;
  active: boolean;
};

const PRESET_TIMES = ["08:00", "14:00", "20:00", "22:00"];

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}
function formatTime(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function timeToDate(t: string) {
  const [h, m] = t.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}

export default function Reminders() {
  const { token } = useAuth();
  const [items, setItems] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [permWarning, setPermWarning] = useState(false);

  // form
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [times, setTimes] = useState<string[]>(["08:00"]);
  const [notes, setNotes] = useState("");
  const [picker, setPicker] = useState<{ open: boolean; index: number | null }>({
    open: false,
    index: null,
  });

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const r = await api("/api/reminders", token);
      if (r.ok) {
        const data: Reminder[] = await r.json();
        setItems(data);
        // Best-effort sync of notifications to match server state
        syncAllReminderNotifications(data).catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Check permission status on mount
  useEffect(() => {
    (async () => {
      const p = await ensureNotificationPermission();
      setPermWarning(!p.granted);
    })();
  }, []);

  const resetForm = () => {
    setName(""); setDosage(""); setTimes(["08:00"]); setNotes("");
  };

  const requestPerm = async () => {
    const p = await ensureNotificationPermission();
    setPermWarning(!p.granted);
    if (!p.granted && !p.canAskAgain) {
      Alert.alert(
        "Notifications blocked",
        "Please enable notifications in Settings so we can remind you to take medicines on time.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ],
      );
    }
  };

  const addTime = () => {
    setPicker({ open: true, index: null });
  };
  const editTime = (idx: number) => {
    setPicker({ open: true, index: idx });
  };
  const removeTime = (idx: number) => {
    setTimes(times.filter((_, i) => i !== idx));
  };

  const onTimePicked = (event: any, selected?: Date) => {
    // Android dismisses on cancel; iOS keeps open
    if (Platform.OS === "android") setPicker({ open: false, index: null });
    if (!selected || event?.type === "dismissed") return;
    const t = formatTime(selected);
    setTimes((prev) => {
      if (picker.index !== null && picker.index >= 0) {
        const next = [...prev];
        next[picker.index] = t;
        return Array.from(new Set(next)).sort();
      }
      if (prev.includes(t)) return prev;
      return [...prev, t].sort();
    });
  };

  const togglePreset = (t: string) => {
    setTimes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t].sort(),
    );
  };

  const save = async () => {
    if (!name.trim() || !dosage.trim() || times.length === 0) {
      Alert.alert("Missing info", "Please fill name, dosage and at least one time.");
      return;
    }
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
        const created: Reminder = await res.json();
        // Ensure permission then schedule
        const p = await ensureNotificationPermission();
        setPermWarning(!p.granted);
        if (p.granted) {
          await scheduleReminderNotifications({
            reminderId: created.id,
            medicineName: created.medicine_name,
            dosage: created.dosage,
            notes: created.notes,
            times: created.times,
          });
        }
        resetForm();
        setShowAdd(false);
        load();
      } else {
        Alert.alert("Could not save", "Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (rem: Reminder) => {
    const res = await api(`/api/reminders/${rem.id}/toggle`, token, { method: "PATCH" });
    if (res.ok) {
      const updated: Reminder = await res.json();
      // Reschedule or cancel notifications
      await cancelReminderNotifications(rem.id);
      if (updated.active) {
        const p = await ensureNotificationPermission();
        if (p.granted) {
          await scheduleReminderNotifications({
            reminderId: updated.id,
            medicineName: updated.medicine_name,
            dosage: updated.dosage,
            notes: updated.notes,
            times: updated.times,
          });
        }
      }
      load();
    }
  };

  const confirmRemove = (rem: Reminder) => {
    Alert.alert(
      "Delete reminder?",
      `Stop reminders for ${rem.medicine_name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await api(`/api/reminders/${rem.id}`, token, { method: "DELETE" });
            await cancelReminderNotifications(rem.id);
            load();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container} testID="reminders-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ResponsiveContainer>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Reminders</Text>
              <Text style={styles.subtitle}>
                {items.length} {items.length === 1 ? "medicine" : "medicines"}
              </Text>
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

          {permWarning && (
            <Pressable onPress={requestPerm} style={styles.permBanner} testID="perm-banner">
              <Ionicons name="notifications-off" size={18} color={theme.colors.error} />
              <Text style={styles.permText}>
                Notifications are off. Tap to enable so you don&apos;t miss a dose.
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.error} />
            </Pressable>
          )}

          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 32 }} />
            ) : items.length === 0 ? (
              <View style={styles.empty}>
                <Ionicons name="alarm-outline" size={56} color={theme.colors.onSurfaceTertiary} />
                <Text style={styles.emptyTitle}>No reminders yet</Text>
                <Text style={styles.emptySub}>
                  Add a medicine and we&apos;ll ping you on time, every day.
                </Text>
                <Pressable
                  style={styles.emptyCta}
                  onPress={() => setShowAdd(true)}
                  testID="empty-add-btn"
                >
                  <Ionicons name="add-circle" size={18} color={theme.colors.onBrand} />
                  <Text style={styles.emptyCtaText}>Add first reminder</Text>
                </Pressable>
              </View>
            ) : (
              items.map((rem) => (
                <View key={rem.id} style={styles.card} testID={`reminder-card-${rem.id}`}>
                  <View style={styles.cardLeft}>
                    <View style={[styles.iconBox, !rem.active && { opacity: 0.4 }]}>
                      <Ionicons name="medkit" size={22} color={theme.colors.brand} />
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
                      onValueChange={() => toggle(rem)}
                      trackColor={{ true: theme.colors.brand, false: theme.colors.borderStrong }}
                      thumbColor="#fff"
                      testID={`toggle-${rem.id}`}
                    />
                    <Pressable
                      onPress={() => confirmRemove(rem)}
                      testID={`delete-${rem.id}`}
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={22} color={theme.colors.error} />
                    </Pressable>
                  </View>
                </View>
              ))
            )}
            <View style={{ height: 100 }} />
          </ScrollView>
        </ResponsiveContainer>
      </SafeAreaView>

      <Modal
        visible={showAdd}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAdd(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalRoot}
        >
          <Pressable style={styles.backdrop} onPress={() => setShowAdd(false)} />
          <ResponsiveContainer style={styles.sheetWrap} maxWidth={560}>
            <ScrollView
              style={styles.sheet}
              contentContainerStyle={{ paddingBottom: theme.spacing["2xl"] }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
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

              <Text style={styles.label}>Quick presets</Text>
              <View style={styles.timeQuick}>
                {PRESET_TIMES.map((t) => {
                  const active = times.includes(t);
                  return (
                    <Pressable
                      key={t}
                      onPress={() => togglePreset(t)}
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

              <View style={styles.timesHeader}>
                <Text style={styles.label}>Selected times ({times.length})</Text>
                <Pressable onPress={addTime} style={styles.addTimeBtn} testID="add-custom-time">
                  <Ionicons name="add" size={16} color={theme.colors.brand} />
                  <Text style={styles.addTimeText}>Custom</Text>
                </Pressable>
              </View>

              {times.length === 0 ? (
                <Text style={styles.timesEmpty}>No times yet. Pick presets or add custom.</Text>
              ) : (
                <View style={styles.selectedTimesWrap}>
                  {times.map((t, idx) => (
                    <View key={`${t}-${idx}`} style={styles.selectedTime}>
                      <Pressable
                        onPress={() => editTime(idx)}
                        style={styles.selectedTimeLeft}
                        testID={`edit-time-${idx}`}
                      >
                        <Ionicons name="time" size={16} color={theme.colors.brand} />
                        <Text style={styles.selectedTimeText}>{t}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => removeTime(idx)}
                        hitSlop={8}
                        testID={`remove-time-${idx}`}
                      >
                        <Ionicons name="close-circle" size={20} color={theme.colors.onSurfaceTertiary} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.label}>Notes (optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="e.g. After meals"
                placeholderTextColor={theme.colors.onSurfaceTertiary}
                style={[styles.input, { height: 64 }]}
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
                  disabled={saving || !name.trim() || !dosage.trim() || times.length === 0}
                  style={[
                    styles.btn,
                    styles.btnPrimary,
                    (saving || !name.trim() || !dosage.trim() || times.length === 0) && {
                      opacity: 0.5,
                    },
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
            </ScrollView>
          </ResponsiveContainer>
        </KeyboardAvoidingView>
      </Modal>

      {picker.open && (
        <DateTimePicker
          mode="time"
          value={
            picker.index !== null && times[picker.index]
              ? timeToDate(times[picker.index])
              : new Date()
          }
          onChange={onTimePicked}
          is24Hour={false}
          display={Platform.OS === "ios" ? "spinner" : "default"}
        />
      )}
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
    minHeight: 44,
  },
  addBtnText: { color: theme.colors.onBrand, fontWeight: "600" },
  permBanner: {
    marginHorizontal: theme.spacing.xl,
    marginBottom: theme.spacing.sm,
    backgroundColor: "rgba(138,46,46,0.18)",
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
  },
  permText: {
    flex: 1,
    color: theme.colors.error,
    fontSize: theme.typography.sm,
    fontWeight: "600",
  },
  scroll: { paddingHorizontal: theme.spacing.xl },
  empty: {
    alignItems: "center",
    paddingVertical: theme.spacing["3xl"],
    gap: theme.spacing.sm,
  },
  emptyTitle: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  emptySub: {
    fontSize: theme.typography.base,
    color: theme.colors.onSurfaceSecondary,
    textAlign: "center",
    maxWidth: 280,
  },
  emptyCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: theme.spacing.md,
    minHeight: 44,
  },
  emptyCtaText: { color: theme.colors.onBrand, fontWeight: "700" },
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
  sheetWrap: {
    maxHeight: "92%",
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
  },
  sheetHandle: {
    alignSelf: "center", width: 40, height: 4, borderRadius: 2,
    backgroundColor: theme.colors.borderStrong, marginBottom: theme.spacing.md,
  },
  sheetTitle: {
    fontSize: theme.typography.xl, fontWeight: "700",
    color: theme.colors.onSurface, marginBottom: theme.spacing.sm,
  },
  label: {
    fontSize: theme.typography.base,
    color: theme.colors.onSurfaceSecondary,
    marginTop: theme.spacing.md,
    marginBottom: 6,
  },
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
    minHeight: 44,
    justifyContent: "center",
  },
  timePickActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  timePickText: { color: theme.colors.onSurface, fontWeight: "600" },
  timePickTextActive: { color: theme.colors.onBrand },
  timesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: theme.spacing.md,
  },
  addTimeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brandTertiary,
  },
  addTimeText: { color: theme.colors.brand, fontWeight: "700", fontSize: theme.typography.sm },
  timesEmpty: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.typography.sm,
    fontStyle: "italic",
    marginTop: 4,
  },
  selectedTimesWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  selectedTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.surfaceSecondary,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  selectedTimeLeft: { flexDirection: "row", alignItems: "center", gap: 4 },
  selectedTimeText: { color: theme.colors.onSurface, fontWeight: "700" },
  sheetActions: {
    flexDirection: "row",
    gap: theme.spacing.md,
    marginTop: theme.spacing.xl,
  },
  btn: { flex: 1, paddingVertical: 14, borderRadius: theme.radius.pill, alignItems: "center", minHeight: 48, justifyContent: "center" },
  btnGhost: { backgroundColor: theme.colors.surfaceSecondary },
  btnPrimary: { backgroundColor: theme.colors.brand },
  btnGhostText: { color: theme.colors.onSurface, fontWeight: "600", fontSize: theme.typography.lg },
  btnPrimaryText: { color: theme.colors.onBrand, fontWeight: "600", fontSize: theme.typography.lg },
});
