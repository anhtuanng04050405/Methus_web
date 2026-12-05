"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, LogOut, ChevronRight, Loader2, Save } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import {
  getRoleLabel,
  getStudentCodeText,
  isStudentRole,
} from "@/lib/models/domain";
import { profilesService } from "@/lib/services/profiles";
import { extractErrorMessage } from "@/lib/utils/format";
import { UserAvatar } from "@/components/ui/UserAvatar";

export function AccountSettingsView() {
  const { profile, refreshProfile, signOut } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(profile?.fullName ?? "");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (profile?.fullName && !isSaving) {
      setFullName(profile.fullName);
    }
  }, [profile?.fullName, isSaving]);

  if (!profile) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (!trimmed) {
      toast.showError("Vui lòng nhập họ và tên");
      return;
    }
    setIsSaving(true);
    try {
      if (trimmed !== profile.fullName) {
        await profilesService.update(profile.id, { fullName: trimmed });
      }
      await refreshProfile();
      toast.showSuccess("Đã cập nhật thông tin tài khoản.");
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
          Cài đặt tài khoản
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          Quản lý thông tin hồ sơ hiển thị và bảo mật tài khoản của bạn.
        </p>
      </div>

      {/* Profile Card */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl border border-[#E2E8E4] bg-white p-6"
      >
        <div className="flex flex-col items-center">
          <UserAvatar
            name={profile.fullName}
            avatarUrl={profile.avatarUrl}
            size="xl"
          />
          <p className="mt-2.5 text-center text-xs text-[#6B7280]">
            Ảnh đại diện được đồng bộ từ tài khoản Google.
          </p>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="settingsFullName"
              className="mb-1.5 block text-sm font-bold text-[#111827]"
            >
              Họ và tên
            </label>
            <input
              id="settingsFullName"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nhập họ và tên hiển thị"
              required
              className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm text-[#111827] outline-none transition focus:border-[#1B3B2E] focus:ring-2 focus:ring-[#1B3B2E]/15"
            />
          </div>

          <div className="divide-y divide-[#E2E8E4] rounded-xl border border-[#E2E8E4] bg-[#F9FAF9] px-4">
            <InfoRow label="Email" value={profile.email} />
            <InfoRow label="Vai trò" value={getRoleLabel(profile.role)} />
            {isStudentRole(profile.role) && (
              <InfoRow label="MSSV" value={getStudentCodeText(profile)} mono />
            )}
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Lưu thay đổi
          </button>
        </div>
      </form>

      {/* Security & Sign Out */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white divide-y divide-[#E2E8E4]">
        <Link
          href="/update-password"
          className="flex items-center justify-between px-5 py-4 transition hover:bg-[#F7F8F7]"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-[#111827]">
            <KeyRound className="h-5 w-5 text-[#1B3B2E]" />
            Đổi mật khẩu
          </span>
          <ChevronRight className="h-4 w-4 text-[#6B7280]" />
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-[#FEF2F2]"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-[#DC2626]">
            <LogOut className="h-5 w-5" />
            Đăng xuất
          </span>
          <ChevronRight className="h-4 w-4 text-[#DC2626]" />
        </button>
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 text-sm">
      <span className="text-[#6B7280]">{label}</span>
      <span
        className={`truncate font-semibold text-[#111827] ${mono ? "font-mono tracking-wider" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}
