import { useSyncExternalStore } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// ⚡ Bolt Optimization:
// Refactored useAuth to use a global shared state via useSyncExternalStore.
// Previously, every component calling useAuth created its own onAuthStateChange listener
// and fired its own getSession() call, causing an N+1 performance bottleneck.
// Now, auth state is fetched exactly once and shared globally across all consumers.
// Expected Impact: Significantly fewer database/network requests on initial load,
// preventing duplicate event listeners.

type AuthState = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
};

let globalState: AuthState = {
  session: null,
  user: null,
  loading: true,
  isAdmin: false,
};

const listeners: Set<() => void> = new Set();
let initialized = false;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateState(newState: Partial<AuthState>) {
  globalState = { ...globalState, ...newState };
  emitChange();
}

function fetchAdminStatus(userId: string) {
  supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle()
    .then(({ data }) => {
      updateState({ isAdmin: !!data });
    });
}

function initAuth() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  supabase.auth.onAuthStateChange((_evt, s) => {
    const newUser = s?.user ?? null;
    const oldUserId = globalState.user?.id;

    updateState({ session: s, user: newUser, loading: false });

    if (!newUser) {
      updateState({ isAdmin: false });
    } else if (newUser.id !== oldUserId) {
      fetchAdminStatus(newUser.id);
    }
  });

  supabase.auth.getSession().then(({ data }) => {
    const s = data.session;
    const newUser = s?.user ?? null;
    const oldUserId = globalState.user?.id;

    updateState({ session: s, user: newUser, loading: false });

    if (!newUser) {
      updateState({ isAdmin: false });
    } else if (newUser.id !== oldUserId) {
      fetchAdminStatus(newUser.id);
    }
  });
}

function subscribe(listener: () => void) {
  initAuth();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return globalState;
}

function getServerSnapshot() {
  return globalState;
}

export function useAuth() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
