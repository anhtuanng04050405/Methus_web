"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert, LogIn } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";

interface AuthErrorViewProps {
  title?: string;
  message?: string;
  details?: string;
  signOutBeforeRedirect?: boolean;
}

export function AuthErrorView({
  title = "Lỗi Xác thực / Sai quyền",
  message = "Phiên đăng nhập đã hết hạn hoặc vai trò tài khoản không phù hợp với không gian bạn chọn.",
  details,
  signOutBeforeRedirect = true,
}: AuthErrorViewProps) {
  const router = useRouter();

  const handleReturnToLogin = async () => {
    if (signOutBeforeRedirect) {
      try {
        const supabase = getSupabaseClient();
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Ignore
      }
    }
    router.replace("/dang-nhap");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FEF2F2] p-6">
      <div className="w-full max-w-[460px] rounded-[20px] border-[1.5px] border-[#FECACA] bg-white p-7 shadow-sm">
        <div className="mx-auto flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#DC2626]/12">
          <ShieldAlert className="h-9 w-9 text-[#DC2626]" />
        </div>
        <div className="mt-4 flex justify-center">
          <span className="rounded-full bg-[#DC2626]/10 px-3 py-1 text-[11px] font-bold tracking-wider text-[#DC2626]">
            LỖI HỆ THỐNG • KIỂM TRA QUYỀN
          </span>
        </div>
        <h1 className="mt-3 text-center text-2xl font-extrabold text-[#DC2626]">
          {title}
        </h1>
        <p className="mt-2.5 text-center text-sm leading-relaxed text-[#374151]">
          {message}
        </p>
        {details && (
          <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs leading-relaxed text-[#991B1B]">
            {details}
          </div>
        )}
        <button
          type="button"
          onClick={() => void handleReturnToLogin()}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] font-bold text-white transition hover:bg-[#B91C1C]"
        >
          <LogIn className="h-4 w-4" />
          Về Đăng nhập
        </button>
      </div>
    </div>
  );
}
