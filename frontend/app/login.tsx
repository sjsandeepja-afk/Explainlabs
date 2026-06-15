import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Platform,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";

import { theme } from "@/src/theme";
import { useAuth } from "@/src/auth/AuthContext";
import { useLanguage } from "@/src/i18n/LanguageContext";
import LanguagePicker from "@/src/components/LanguagePicker";

const BG_URL =
  "https://images.unsplash.com/photo-1603277578692-c699f37c67d3?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzR8MHwxfHNlYXJjaHwxfHxjYWxtJTIwYWJzdHJhY3QlMjBncmVlbiUyMGhlYWx0aCUyMGJhY2tncm91bmR8ZW58MHx8fHwxNzgxNTA5NDE4fDA&ixlib=rb-4.1.0&q=85";

function getRedirectUrl(): string {
  if (Platform.OS === "web") {
    return globalThis.location?.origin + "/";
  }
  return Linking.createURL("auth");
}

async function processSessionFromUrl(url: string): Promise<string | null> {
  try {
    const u = new URL(url);
    const hash = u.hash?.startsWith("#") ? u.hash.slice(1) : u.hash;
    const hashParams = new URLSearchParams(hash || "");
    const queryParams = new URLSearchParams(u.search || "");
    return hashParams.get("session_id") || queryParams.get("session_id");
  } catch {
    return null;
  }
}

export default function Login() {
  const router = useRouter();
  const { user, signInWithSessionId, kickedOut, clearKickedOut } = useAuth();
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLangPicker, setShowLangPicker] = useState(false);

  // Show a one-time notice if user was signed out because another device signed in
  useEffect(() => {
    if (kickedOut) {
      setError("You were signed out because this account signed in on another device.");
    }
  }, [kickedOut]);

  // Web: parse session_id from URL on mount
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const href = globalThis.location?.href;
    if (!href) return;
    (async () => {
      const sid = await processSessionFromUrl(href);
      if (sid) {
        setBusy(true);
        const u = await signInWithSessionId(sid);
        try {
          globalThis.history?.replaceState(null, "", globalThis.location?.pathname || "/");
        } catch {}
        setBusy(false);
        if (u) router.replace("/(tabs)");
        else setError("Sign-in failed. Please try again.");
      }
    })();
  }, [signInWithSessionId, router]);

  useEffect(() => {
    if (user) router.replace("/(tabs)");
  }, [user, router]);

  const handleGoogleAuth = async () => {
    setError(null);
    clearKickedOut();
    setBusy(true);
    try {
      const redirect = getRedirectUrl();
      const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirect)}`;

      if (Platform.OS === "web") {
        globalThis.location.href = authUrl;
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirect);
      if (result.type !== "success" || !result.url) {
        setBusy(false);
        return;
      }
      const sid = await processSessionFromUrl(result.url);
      if (!sid) {
        setError("No session received from Google");
        setBusy(false);
        return;
      }
      const u = await signInWithSessionId(sid);
      setBusy(false);
      if (u) router.replace("/(tabs)");
      else setError("Sign-in failed. Please try again.");
    } catch (e) {
      console.warn(e);
      setError("Something went wrong. Try again.");
      setBusy(false);
    }
  };

  return (
    <View style={styles.container} testID="login-screen">
      <Image source={{ uri: BG_URL }} style={StyleSheet.absoluteFill} contentFit="cover" />
      <LinearGradient
        colors={["rgba(28,25,23,0)", "rgba(28,25,23,0.55)", "rgba(28,25,23,0.92)"]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.headerWrap}>
          <View style={styles.topRow}>
            <View style={styles.logoBadge}>
              <Ionicons name="medical" size={28} color={theme.colors.onBrand} />
            </View>
            <Pressable
              onPress={() => setShowLangPicker(true)}
              style={styles.langChip}
              testID="login-language-chip"
            >
              <Ionicons name="language" size={16} color={theme.colors.onSurfaceInverse} />
              <Text style={styles.langChipText}>{language.native}</Text>
              <Ionicons name="chevron-down" size={14} color={theme.colors.onSurfaceInverse} />
            </Pressable>
          </View>
          <Text style={styles.brand}>ExplainReports</Text>
          <Text style={styles.tagline}>Apni prescription aur lab reports ko {"\n"}simple bhasha mein samjhein</Text>
        </View>

        <View style={styles.bottomWrap}>
          <View style={styles.featuresCard}>
            <FeatureRow icon="document-text" text="AI-powered report analysis" />
            <FeatureRow icon="language" text="Hindi & English explanations" />
            <FeatureRow icon="alarm" text="Smart medicine reminders" />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable
            testID="google-signin-button"
            onPress={handleGoogleAuth}
            disabled={busy}
            style={({ pressed }) => [
              styles.googleBtn,
              pressed && { opacity: 0.85 },
              busy && { opacity: 0.6 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color={theme.colors.brand} />
            ) : (
              <>
                <Ionicons name="logo-google" size={20} color={theme.colors.brand} />
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </>
            )}
          </Pressable>

          <Text style={styles.legal}>By continuing, you agree to our Terms & Privacy</Text>
        </View>
      </SafeAreaView>

      <LanguagePicker visible={showLangPicker} onClose={() => setShowLangPicker(false)} />
    </View>
  );
}

function FeatureRow({ icon, text }: { icon: any; text: string }) {
  return (
    <View style={styles.featureRow}>
      <Ionicons name={icon} size={18} color={theme.colors.brand} />
      <Text style={styles.featureText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  safe: { flex: 1, paddingHorizontal: theme.spacing.xl, justifyContent: "space-between" },
  headerWrap: { marginTop: theme.spacing["2xl"], alignItems: "flex-start" },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    marginBottom: theme.spacing.md,
  },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  langChipText: { color: theme.colors.onSurfaceInverse, fontWeight: "600", fontSize: theme.typography.sm },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    color: theme.colors.onSurfaceInverse,
    fontSize: 32,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  tagline: {
    color: theme.colors.onSurfaceInverse,
    opacity: 0.85,
    fontSize: theme.typography.lg,
    marginTop: theme.spacing.sm,
    lineHeight: 22,
  },
  bottomWrap: { gap: theme.spacing.lg, marginBottom: theme.spacing.lg },
  featuresCard: {
    backgroundColor: "rgba(250,250,249,0.96)",
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  featureRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing.md },
  featureText: { color: theme.colors.onSurface, fontSize: theme.typography.lg },
  googleBtn: {
    backgroundColor: theme.colors.surface,
    paddingVertical: 16,
    borderRadius: theme.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.sm,
    minHeight: 52,
  },
  googleBtnText: { color: theme.colors.brand, fontSize: theme.typography.lg, fontWeight: "600" },
  legal: {
    color: theme.colors.onSurfaceInverse,
    opacity: 0.7,
    fontSize: theme.typography.sm,
    textAlign: "center",
  },
  errorText: {
    color: "#FFD7D7",
    fontSize: theme.typography.base,
    textAlign: "center",
  },
});
