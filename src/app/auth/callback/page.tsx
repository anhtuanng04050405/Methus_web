"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase/client";
import { profilesService } from "@/lib/services/profiles";
import {
  getRoleLabel,
  isLecturerRole,
  matchesRequestedRole,
} from "@/lib/models/domain";
import { useAuth } from "@/components/providers/AuthProvider";
import { AuthErrorView } from "@/components/auth/AuthErrorView";

function wasJustAutoCreatedByUnregisteredOAuth(authUser: User | null): boolean {
  if (!authUser) return false;
  const provider = String(authUser.app_metadata?.provider ?? "").toLowerCase();
  const registeredFlag =
    authUser.user_metadata?.registered_in_app === true ||
    authUser.user_metadata?.role != null;
  if (provider !== "google" || registeredFlag) return false;
  const createdAt = new Date(authUser.created_at);
  if (Number.isNaN(createdAt.getTime())) return false;
  const ageSeconds = Math.abs((Date.now() - createdAt.getTime()) / 1000);
  return ageSeconds < 25;
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [errorState, setErrorState] = useState<{
    title: string;
    message: string;
    details?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;

    const finalizeOAuth = async () => {
      const supabase = getSupabaseClient();
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      if (code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => {});
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;
      if (!session?.user) {
        setErrorState({
          title: "Lỗi Xác thực / Hết phiên",
          message: "Không tìm thấy phiên đăng nhập hợp lệ từ máy chủ.",
        });
        return;
      }

      let mode = params.get("mode") || "signin";
      let role = params.get("role") || "student";
      let fullName = "";
      try {
        const stored = sessionStorage.getItem("methus_oauth_intent");
        if (stored) {
          const parsed = JSON.parse(stored) as {
            mode?: string;
            role?: string;
            fullName?: string;
          };
          if (parsed.mode) mode = parsed.mode;
          if (parsed.role) role = parsed.role;
          if (parsed.fullName) fullName = parsed.fullName;
          sessionStorage.removeItem("methus_oauth_intent");
        }
      } catch {
        // Ignore
      }

      const isSignUp = mode === "signup";

      // Chặn đăng nhập Google nếu chưa đăng ký tài khoản
      if (!isSignUp) {
        let existingProfile = null;
        try {
          existingProfile =
            await profilesService.getRegisteredProfileForCurrentUser();
        } catch {
          // Ignore
        }

        const autoCreatedNow = wasJustAutoCreatedByUnregisteredOAuth(
          session.user
        );

        if (!existingProfile || autoCreatedNow) {
          await profilesService.abortUnregisteredOAuthSignIn();
          try {
            await supabase.auth.signOut({ scope: "local" });
          } catch {
            // Ignore
          }
          if (!active) return;
          setErrorState({
            title: "Tài khoản Google chưa đăng ký",
            message:
              'Tài khoản Google này chưa được đăng ký. Vui lòng chuyển sang tab "Đăng ký" để tạo tài khoản trước khi đăng nhập.',
          });
          return;
        }
      } else {
        try {
          await supabase.auth.updateUser({
            data: { role, registered_in_app: true },
          });
        } catch {
          // Ignore
        }
      }

      const result = await profilesService.loadCurrentUserProfile({
        syncRoleIfNew: isSignUp ? role : null,
        syncFullName: isSignUp && fullName ? fullName : null,
      });

      if (!active) return;
      const profile = result.profile;
      if (!profile) {
        setErrorState({
          title: "Lỗi Xác thực / Không có hồ sơ",
          message: "Không thể tải thông tin hồ sơ người dùng.",
        });
        return;
      }

      if (isSignUp && !matchesRequestedRole(profile, role)) {
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch {
          // Ignore
        }
        if (!active) return;
        const requestedLabel = role === "lecturer" ? "Giảng viên" : "Sinh viên";
        setErrorState({
          title: "Lỗi Xác thực / Sai quyền",
          message: `Tài khoản "${profile.email}" thuộc vai trò ${getRoleLabel(profile.role)}, không khớp với không gian ${requestedLabel} mà bạn đã chọn.`,
          details: `Vui lòng quay lại màn hình Đăng nhập để vào đúng không gian "${getRoleLabel(profile.role)}".`,
        });
        return;
      }

      await refreshProfile();
      router.replace(isLecturerRole(profile.role) ? "/gv" : "/sv");
    };

    void finalizeOAuth();
    return () => {
      active = false;
    };
  }, [refreshProfile, router]);

  if (errorState) {
    return (
      <AuthErrorView
        title={errorState.title}
        message={errorState.message}
        details={errorState.details}
        signOutBeforeRedirect={false}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
      <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
      <p className="text-sm font-medium">Đang hoàn tất xác thực...</p>
    </div>
  );
}
