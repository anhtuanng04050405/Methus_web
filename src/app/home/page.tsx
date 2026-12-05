"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { isLecturerRole } from "@/lib/models/domain";
import { AuthErrorView } from "@/components/auth/AuthErrorView";

export default function HomeRouterPage() {
  const router = useRouter();
  const { session, profile, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (session && profile) {
      router.replace(isLecturerRole(profile.role) ? "/gv" : "/sv");
    }
  }, [isLoading, session, profile, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">Đang kiểm tra quyền truy cập...</p>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <AuthErrorView
        title="Lỗi Xác thực / Hết phiên"
        message="Phiên đăng nhập của bạn đã hết hạn hoặc không hợp lệ."
        details="Vui lòng đăng nhập lại để tiếp tục sử dụng hệ thống."
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
      <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
      <p className="text-sm font-medium">Đang chuyển hướng...</p>
    </div>
  );
}
