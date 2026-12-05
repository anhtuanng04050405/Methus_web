"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { getRoleLabel, matchesRequestedRole } from "@/lib/models/domain";
import { AuthErrorView } from "@/components/auth/AuthErrorView";

interface RoleGuardProps {
  requiredRole: "student" | "lecturer";
  children: React.ReactNode;
}

export function RoleGuard({ requiredRole, children }: RoleGuardProps) {
  const { session, profile, isLoading } = useAuth();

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

  if (!matchesRequestedRole(profile, requiredRole)) {
    const targetSpace =
      requiredRole === "lecturer" ? "Giảng viên (/gv)" : "Sinh viên (/sv)";
    return (
      <AuthErrorView
        title="Lỗi Xác thực / Sai quyền"
        message={`Tài khoản "${profile.email}" (${getRoleLabel(profile.role)}) không được phép truy cập không gian ${targetSpace}.`}
        details="Hệ thống đã chặn truy cập trái vai trò (SV ↔ GV)."
      />
    );
  }

  return <>{children}</>;
}
