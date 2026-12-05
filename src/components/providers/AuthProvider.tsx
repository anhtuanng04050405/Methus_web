"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/models/domain";
import { profilesService } from "@/lib/services/profiles";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  warning: string | null;
  isLoading: boolean;
  refreshProfile: () => Promise<UserProfile | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadProfileForSession = useCallback(
    async (activeSession: Session | null) => {
      if (!activeSession?.user) {
        setProfile(null);
        setWarning(null);
        setIsLoading(false);
        return null;
      }
      const res = await profilesService.loadCurrentUserProfile();
      setProfile(res.profile);
      setWarning(res.warning ?? null);
      setIsLoading(false);
      return res.profile;
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    const supabase = getSupabaseClient();
    const {
      data: { session: current },
    } = await supabase.auth.getSession();
    setSession(current);
    return loadProfileForSession(current);
  }, [loadProfileForSession]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    try {
      await supabase.auth.signOut();
    } catch {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Ignore
      }
    }
    setSession(null);
    setProfile(null);
    setWarning(null);
    router.replace("/dang-nhap");
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session: initial } }) => {
      if (!mounted) return;
      setSession(initial);
      void loadProfileForSession(initial);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") {
        router.push("/update-password");
        return;
      }
      if (event === "SIGNED_OUT") {
        setProfile(null);
        setWarning(null);
        setIsLoading(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        void loadProfileForSession(nextSession);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfileForSession, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      warning,
      isLoading,
      refreshProfile,
      signOut,
    }),
    [session, profile, warning, isLoading, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
