import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || "";
const TOKEN_KEY = "mediclear_token";

export type User = {
  user_id: string;
  email: string;
  name: string;
  picture?: string | null;
  session_started_at?: string | null;
  device_label?: string | null;
};

type AuthState = {
  user: User | null;
  token: string | null;
  loading: boolean;
  signInWithSessionId: (sessionId: string) => Promise<User | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

async function readToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function writeToken(value: string | null): Promise<void> {
  if (Platform.OS === "web") {
    try {
      if (value) globalThis.localStorage?.setItem(TOKEN_KEY, value);
      else globalThis.localStorage?.removeItem(TOKEN_KEY);
    } catch {}
    return;
  }
  try {
    if (value) await SecureStore.setItemAsync(TOKEN_KEY, value);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {}
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [kickedOut, setKickedOut] = useState(false);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const fetchMe = useCallback(async (tok: string): Promise<{ user: User | null; status: number }> => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) return { user: null, status: res.status };
      return { user: (await res.json()) as User, status: 200 };
    } catch {
      return { user: null, status: 0 };
    }
  }, []);

  const refresh = useCallback(async () => {
    const tok = await readToken();
    if (!tok) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return;
    }
    const { user: me, status } = await fetchMe(tok);
    if (me) {
      setUser(me);
      setToken(tok);
    } else {
      // 401 = session killed (another device logged in or token expired)
      await writeToken(null);
      setUser(null);
      setToken(null);
      if (status === 401) setKickedOut(true);
    }
    setLoading(false);
  }, [fetchMe]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Re-verify session when app returns to foreground AND every 30s while
  // foreground. If someone else logged in on another device, this user gets
  // signed out quickly (no simultaneous active sessions ever).
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    const verifyNow = async () => {
      const tok = tokenRef.current;
      if (!tok) return;
      const { user: me, status } = await fetchMe(tok);
      if (!me && status === 401) {
        await writeToken(null);
        setUser(null);
        setToken(null);
        setKickedOut(true);
      }
    };

    const startPolling = () => {
      if (interval) return;
      interval = setInterval(verifyNow, 30000);
    };
    const stopPolling = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };

    // Start polling immediately if currently active
    if (AppState.currentState === "active") startPolling();

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        verifyNow();
        startPolling();
      } else {
        stopPolling();
      }
    });

    return () => {
      sub.remove();
      stopPolling();
    };
  }, [fetchMe]);

  const signInWithSessionId = useCallback(async (sessionId: string): Promise<User | null> => {
    let deviceLabel = "Unknown device";
    try {
      if (Platform.OS === "web") {
        const ua = (globalThis as any).navigator?.userAgent || "Web";
        deviceLabel = `Web · ${String(ua).slice(0, 60)}`;
      } else {
        deviceLabel = `${Platform.OS === "ios" ? "iOS" : "Android"} · ${String(Platform.Version)}`;
      }
    } catch {}
    const res = await fetch(`${BACKEND_URL}/api/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, device_label: deviceLabel }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    await writeToken(data.session_token);
    setToken(data.session_token);
    setUser(data.user);
    setKickedOut(false);
    return data.user;
  }, []);

  const signOut = useCallback(
    async (opts?: { silent?: boolean; kicked?: boolean }) => {
      const t = tokenRef.current;
      if (t && !opts?.silent) {
        try {
          await fetch(`${BACKEND_URL}/api/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${t}` },
          });
        } catch {}
      }
      await writeToken(null);
      setUser(null);
      setToken(null);
      if (opts?.kicked) setKickedOut(true);
    },
    []
  );

  const clearKickedOut = useCallback(() => setKickedOut(false), []);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, kickedOut, signInWithSessionId, signOut, clearKickedOut, refresh }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function api(path: string, token: string | null, init: RequestInit = {}) {
  return fetch(`${BACKEND_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  }).then(async (res) => {
    // Global 401 handler — session killed (another device or expired).
    if (res.status === 401 && token) {
      try {
        await writeToken(null);
      } catch {}
      try {
        // Notify any listeners (AuthContext checks token via AppState too).
        // Fire a custom event-like global flag readable by app screens if needed.
        (globalThis as any).__mediclear_kicked_out = Date.now();
      } catch {}
    }
    return res;
  });
}
