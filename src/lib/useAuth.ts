import { useSyncExternalStore, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// ⚡ Bolt Optimization:
// Previously, every component calling `useAuth` registered its own `onAuthStateChange`
// listener and made a separate `getSession()` call. This caused an N+1 performance bottleneck
// as the app scaled.
// We now use a global singleton state and `useSyncExternalStore` so there is only a single
// auth state listener and `getSession` call for the entire application.
// Expected Impact: Reduces redundant network calls and CPU usage from multiple listeners.

type AuthState = {
  session: Session | null;
  user: User | null;
  loading: boolean;
};

let globalAuthState: AuthState = {
  session: null,
  user: null,
  loading: true,
};

const listeners = new Set<() => void>();
let isInitialized = false;

function subscribe(listener: () => void) {
  listeners.add(listener);

  if (!isInitialized) {
    isInitialized = true;

    // Initial fetch
    supabase.auth.getSession().then(({ data }) => {
      globalAuthState = {
        session: data.session,
        user: data.session?.user ?? null,
        loading: false,
      };
      notifyListeners();
    });

    // Subscribe to auth changes
    supabase.auth.onAuthStateChange((_evt, s) => {
      globalAuthState = {
        ...globalAuthState,
        session: s,
        user: s?.user ?? null,
      };
      notifyListeners();
    });
  }

  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return globalAuthState;
}

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function useAuth() {
  const authState = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!authState.user) {
      setIsAdmin(false);
      return;
    }
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", authState.user.id)
      .eq("role", "admin")
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setIsAdmin(!!data);
      });
    return () => {
      cancelled = true;
    };
  }, [authState.user]);

  return {
    session: authState.session,
    user: authState.user,
    loading: authState.loading,
    isAdmin,
  };
}
