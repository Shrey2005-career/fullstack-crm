import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { ApiError, apiRequest, onSessionExpired } from "../../shared/api/client";

type Profile = { id: string; email: string };
export type AuthMode = "login" | "register";

type Session = {
  user: Profile | null;
  expired: boolean;
  authenticate: (mode: AuthMode, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<Session | null>(null);

export function useAuth() {
  const session = useContext(AuthContext);
  if (!session) throw new Error("AuthProvider is required.");
  return session;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [expired, setExpired] = useState(false);
  const [startup, setStartup] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const changes = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    function restore() {
      setUser(null);
      setExpired(false);
      setStartup("loading");
      setAttempt(value => value + 1);
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) restore();
    }
    const channel = new BroadcastChannel("crm-auth");
    changes.current = channel;
    channel.onmessage = restore;
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      changes.current = null;
      channel.close();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Profile>("/auth/me", { signal: controller.signal }).then(profile => {
      if (controller.signal.aborted) return;
      setUser(profile);
      setStartup("ready");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setStartup(error instanceof ApiError && error.status === 401 ? "ready" : "error");
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => onSessionExpired(() => {
    setUser(null);
    setExpired(true);
  }), []);

  const authenticate = useCallback(async (mode: AuthMode, email: string, password: string) => {
    const profile = await apiRequest<Profile>(`/auth/${mode}`, {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setExpired(false);
    setUser(profile);
    changes.current?.postMessage("changed");
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    setExpired(false);
    setUser(null);
    changes.current?.postMessage("changed");
  }, []);

  if (startup === "loading") return <main className="auth-panel"><p role="status">Checking your session…</p></main>;
  if (startup === "error") {
    return <main className="auth-panel">
      <h1>Session unavailable</h1>
      <p role="alert">We couldn’t check your session. Check your connection and try again.</p>
      <button onClick={() => { setStartup("loading"); setAttempt(value => value + 1); }}>Try again</button>
    </main>;
  }
  return <AuthContext.Provider value={{ user, expired, authenticate, logout }}>{children}</AuthContext.Provider>;
}

export function RequireAuth() {
  const { user } = useAuth();
  const { pathname, search, hash } = useLocation();
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname + search + hash }} />;
}
