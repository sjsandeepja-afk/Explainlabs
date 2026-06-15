import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import { theme } from "@/src/theme";
import { useAuth } from "@/src/auth/AuthContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import LanguagePicker from "@/src/components/LanguagePicker";

export default function Profile() {
  const { user, signOut } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const [showPicker, setShowPicker] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
  };

  return (
    <View style={styles.container} testID="profile-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Profile</Text>

          <View style={styles.card}>
            <View style={styles.avatarWrap}>
              {user?.picture ? (
                <Image source={{ uri: user.picture }} style={styles.avatar} contentFit="cover" />
              ) : (
                <Ionicons name="person" size={40} color={theme.colors.brand} />
              )}
            </View>
            <Text style={styles.userName}>{user?.name || "User"}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
          </View>

          <View style={styles.menu}>
            <MenuRow icon="document-text" label="My Reports" onPress={() => router.push("/(tabs)/history")} testID="menu-reports" />
            <MenuRow icon="alarm" label="Medicine Reminders" onPress={() => router.push("/(tabs)/reminders")} testID="menu-reminders" />
            <MenuRow icon="shield-checkmark" label="Privacy & Data" onPress={() => {}} testID="menu-privacy" />
            <MenuRow icon="information-circle" label="About MediClear" onPress={() => {}} testID="menu-about" />
          </View>

          <Pressable onPress={handleSignOut} style={styles.signOut} testID="signout-button">
            <Ionicons name="log-out-outline" size={20} color={theme.colors.error} />
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>

          <Text style={styles.disclaimer}>
            MediClear is an AI assistant and not a substitute for medical advice.{"\n"}
            Always consult your doctor for treatment decisions.
          </Text>
        </ScrollView>
      </SafeAreaView>
      <LanguagePicker visible={showPicker} onClose={() => setShowPicker(false)} />
    </View>
  );
}

function MenuRow({ icon, label, onPress, testID }: { icon: any; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.row} testID={testID}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={theme.colors.brand} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xl },
  title: { fontSize: theme.typography["3xl"], fontWeight: "700", color: theme.colors.onSurface, marginBottom: theme.spacing.lg },
  card: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.xl,
    alignItems: "center",
    marginBottom: theme.spacing.xl,
  },
  avatarWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
    marginBottom: theme.spacing.md,
    overflow: "hidden",
  },
  avatar: { width: 80, height: 80 },
  userName: { fontSize: theme.typography.xl, fontWeight: "700", color: theme.colors.onSurface },
  userEmail: { fontSize: theme.typography.base, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  menu: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.md, overflow: "hidden", marginBottom: theme.spacing.lg },
  row: {
    flexDirection: "row", alignItems: "center", gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border,
  },
  rowIcon: {
    width: 36, height: 36, borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center", justifyContent: "center",
  },
  rowLabel: { flex: 1, fontSize: theme.typography.lg, color: theme.colors.onSurface, fontWeight: "500" },
  rowSubLabel: { fontSize: theme.typography.sm, color: theme.colors.onSurfaceSecondary, marginTop: 2 },
  signOut: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.md,
    backgroundColor: "#FFF1F1",
    borderRadius: theme.radius.md,
  },
  signOutText: { color: theme.colors.error, fontSize: theme.typography.lg, fontWeight: "600" },
  disclaimer: {
    marginTop: theme.spacing.xl,
    fontSize: theme.typography.sm,
    color: theme.colors.onSurfaceTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
});
