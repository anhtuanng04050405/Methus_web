"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Loader2 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { extractErrorMessage } from "@/lib/utils/format";
import { useToast } from "@/components/providers/ToastProvider";
import { MethusLogo } from "@/components/ui/MethusLogo";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const toast = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 6) {
      toast.showError("Mật khẩu mới phải có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.showError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setIsSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword.trim(),
      });
      if (error) throw error;
      toast.showSuccess("Đổi mật khẩu thành công.");
      router.replace("/home");
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111827]">
      <header className="border-b border-[#E2E8E4] bg-white">
        <div className="mx-auto flex h-16 max-w-[1040px] items-center justify-between px-5">
          <MethusLogo href="/home" />
          <Link
            href="/home"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[440px] px-5 py-12">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl border border-[#E2E8E4] bg-white p-7 shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF6ED] text-[#1B3B2E]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#111827]">
                Đổi mật khẩu
              </h1>
              <p className="text-xs text-[#6B7280]">
                Nhập mật khẩu mới cho tài khoản của bạn.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#111827]">
                Mật khẩu mới
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full rounded-[10px] border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#111827]">
                Xác nhận mật khẩu mới
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full rounded-[10px] border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Cập nhật mật khẩu
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
