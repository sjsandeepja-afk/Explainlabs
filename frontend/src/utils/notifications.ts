import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * Single source of truth for local notification scheduling
 * for medicine reminders.
 *
 * NOTE: Local notifications work in Expo Go on Android,
 * but on iOS you must run a development build for full functionality.
 */

// Configure how foreground notifications behave (banner + sound)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let _androidChannelReady = false;

async function ensureAndroidChannel() {
  if (Platform.OS !== "android" || _androidChannelReady) return;
  await Notifications.setNotificationChannelAsync("medicine-reminders", {
    name: "Medicine Reminders",
    description: "Daily reminders for your medicines",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#0EA5A4",
    sound: "default",
  });
  _androidChannelReady = true;
}

/**
 * Ensure permission to send notifications. Safe to call repeatedly.
 * Returns true if granted, false otherwise.
 */
export async function ensureNotificationPermission(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  if (!Device.isDevice && Platform.OS !== "web") {
    // Simulators/emulators may still work, but flag for clarity.
  }
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return { granted: true, canAskAgain: current.canAskAgain };
  if (!current.canAskAgain) return { granted: false, canAskAgain: false };
  const req = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: false,
      allowSound: true,
    },
  });
  return { granted: req.granted, canAskAgain: req.canAskAgain };
}

/**
 * Parse "HH:MM" 24h string into {hour, minute}.
 */
function parseTime(t: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return { hour: h, minute: min };
}

/**
 * Schedule daily repeating local notifications for the given reminder.
 * Returns array of notification IDs that were created.
 */
export async function scheduleReminderNotifications(opts: {
  reminderId: string;
  medicineName: string;
  dosage: string;
  notes?: string;
  times: string[]; // ["08:00", "20:00"]
}): Promise<string[]> {
  const { medicineName, dosage, notes, times, reminderId } = opts;
  await ensureAndroidChannel();
  const ids: string[] = [];
  for (const t of times) {
    const parsed = parseTime(t);
    if (!parsed) continue;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: `💊 Time for ${medicineName}`,
          body: `${dosage}${notes ? ` — ${notes}` : ""}`,
          sound: "default",
          data: { reminderId, time: t },
          ...(Platform.OS === "android" ? { channelId: "medicine-reminders" } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: parsed.hour,
          minute: parsed.minute,
        },
      });
      ids.push(id);
    } catch (e) {
      console.warn("Failed to schedule notification for", t, e);
    }
  }
  return ids;
}

/**
 * Cancel notifications previously scheduled for a reminder.
 * We look up by data.reminderId across all scheduled notifications.
 */
export async function cancelReminderNotifications(reminderId: string): Promise<number> {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    let count = 0;
    for (const n of all) {
      const data = (n.content?.data as any) || {};
      if (data.reminderId === reminderId) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
        count++;
      }
    }
    return count;
  } catch (e) {
    console.warn("Failed to cancel notifications for reminder", reminderId, e);
    return 0;
  }
}

/**
 * Re-sync ALL scheduled notifications to match the given list of reminders.
 * Cancels everything first, then reschedules from the provided list.
 * Use this on app start or after bulk changes.
 */
export async function syncAllReminderNotifications(
  reminders: Array<{
    id: string;
    medicine_name: string;
    dosage: string;
    notes?: string;
    times: string[];
    active: boolean;
  }>,
) {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const r of reminders) {
      if (!r.active) continue;
      await scheduleReminderNotifications({
        reminderId: r.id,
        medicineName: r.medicine_name,
        dosage: r.dosage,
        notes: r.notes,
        times: r.times,
      });
    }
  } catch (e) {
    console.warn("Failed to sync all reminder notifications", e);
  }
}
