"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  GraduationCap,
  Presentation,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { profilesService } from "@/lib/services/profiles";
import {
  getRoleLabel,
  isLecturerRole,
  matchesRequestedRole,
} from "@/lib/models/domain";
import { extractErrorMessage } from "@/lib/utils/format";
import { useToast } from "@/components/providers/ToastProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { MethusLogo } from "@/components/ui/MethusLogo";

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function AuthPage() {
  const router = useRouter();
  const toast = useToast();
  const { refreshProfile } = useAuth();

  const [isSigningIn, setIsSigningIn] = useState(true);
  const [selectedRole, setSelectedRole] = useState<"student" | "lecturer">(
    "student"
  );
  const [isRecovering, setIsRecovering] = useState(false);
  const [isEnteringOtp, setIsEnteringOtp] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifyingRole, setIsVerifyingRole] = useState(false);
  const [inlineAlert, setInlineAlert] = useState<string | null>(null);

  const headerTitle = isRecovering
    ? "Quên mật khẩu"
    : isSigningIn
      ? "Đăng nhập"
      : "Đăng ký";

  const selectedRoleLabel =
    selectedRole === "lecturer" ? "Giảng viên" : "Sinh viên";

  const switchTab = (signIn: boolean) => {
    setIsSigningIn(signIn);
    setIsRecovering(false);
    setIsEnteringOtp(false);
    setInlineAlert(null);
  };

  const verifyRoleAndNavigate = async (isSignUp: boolean) => {
    setIsVerifyingRole(true);
    setInlineAlert(null);
    try {
      const supabase = getSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setIsVerifyingRole(false);
        router.replace("/loi-xac-thuc");
        return;
      }

      const result = await profilesService.loadCurrentUserProfile({
        syncRoleIfNew: isSignUp ? selectedRole : null,
        syncFullName:
          isSignUp && fullName.trim().length > 0 ? fullName.trim() : null,
      });

      const profile = result.profile;
      if (!profile) {
        setIsVerifyingRole(false);
        router.replace("/loi-xac-thuc");
        return;
      }

      if (isSignUp && !matchesRequestedRole(profile, selectedRole)) {
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch {
          // Ignore
        }
        setIsVerifyingRole(false);
        setInlineAlert(
          `Tài khoản "${profile.email}" thuộc vai trò ${getRoleLabel(profile.role)}, không khớp với không gian ${selectedRoleLabel} mà bạn đã chọn.`
        );
        return;
      }

      await refreshProfile();
      router.replace(isLecturerRole(profile.role) ? "/gv" : "/sv");
    } catch (error) {
      setIsVerifyingRole(false);
      toast.showError(extractErrorMessage(error));
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineAlert(null);

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!isSigningIn && !fullName.trim()) {
      setInlineAlert("Vui lòng nhập họ và tên.");
      return;
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setInlineAlert("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }
    if (cleanPassword.length < 6) {
      setInlineAlert("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }
    if (!isSigningIn && password !== confirmPassword) {
      setInlineAlert("Mật khẩu xác nhận không khớp.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      if (isSigningIn) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        if (error) throw error;
        if (data.session) {
          await verifyRoleAndNavigate(false);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: cleanPassword,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: fullName.trim(),
              role: selectedRole,
              registered_in_app: true,
            },
          },
        });
        if (error) throw error;

        const identities = data.user?.identities;
        if (identities && identities.length === 0) {
          setInlineAlert(
            "Email này đã được đăng ký trước đó. Vui lòng chuyển sang tab Đăng nhập."
          );
          return;
        }

        if (data.session) {
          await verifyRoleAndNavigate(true);
          return;
        }

        toast.showSuccess(
          `Đăng ký tài khoản ${selectedRoleLabel} thành công! Vui lòng kiểm tra hộp thư Gmail để xác nhận email trước khi đăng nhập.`
        );
        switchTab(true);
      }
    } catch (error) {
      const msg = extractErrorMessage(error);
      setInlineAlert(msg);
      toast.showError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setInlineAlert(null);
    setIsSubmitting(true);
    try {
      const mode = isSigningIn ? "signin" : "signup";
      sessionStorage.setItem(
        "methus_oauth_intent",
        JSON.stringify({
          mode,
          role: selectedRole,
          fullName: !isSigningIn ? fullName.trim() : "",
        })
      );

      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?mode=${mode}&role=${selectedRole}`,
        },
      });
      if (error) throw error;
    } catch (error) {
      setIsSubmitting(false);
      const msg = extractErrorMessage(error);
      setInlineAlert(msg);
      toast.showError(msg);
    }
  };

  const handleSendRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineAlert(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setInlineAlert("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }
    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/update-password`,
      });
      if (error) throw error;
      toast.showSuccess("Đã gửi mã OTP đặt lại mật khẩu tới email của bạn");
      setIsEnteringOtp(true);
    } catch (error) {
      const msg = extractErrorMessage(error);
      setInlineAlert(msg);
      toast.showError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtpAndChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineAlert(null);
    if (!otp.trim()) {
      setInlineAlert("Vui lòng nhập mã OTP.");
      return;
    }
    if (newPassword.trim().length < 6) {
      setInlineAlert("Mật khẩu mới phải có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setInlineAlert("Mật khẩu xác nhận không khớp.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { error: otpErr } = await supabase.auth.verifyOtp({
        type: "recovery",
        email: email.trim(),
        token: otp.trim(),
      });
      if (otpErr) throw otpErr;

      const { error: updErr } = await supabase.auth.updateUser({
        password: newPassword.trim(),
      });
      if (updErr) throw updErr;

      toast.showSuccess("Cập nhật mật khẩu thành công");
      setIsRecovering(false);
      setIsEnteringOtp(false);
      setIsSigningIn(true);
      setOtp("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (error) {
      const msg = extractErrorMessage(error);
      setInlineAlert(msg);
      toast.showError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111827]">
      {/* Top Bar */}
      <header className="border-b border-[#E2E8E4] bg-white">
        <div className="mx-auto flex h-16 max-w-[1040px] items-center justify-between px-5">
          <MethusLogo href="/" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-[#50635D] transition hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Trang chủ
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-[460px] flex-col px-5 py-10">
        {!isSupabaseConfigured && (
          <div className="mb-4 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
            Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL và
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
          </div>
        )}

        <div className="rounded-[20px] border border-[#E2E8E4] bg-white p-7 shadow-sm">
          {/* Logo Mark */}
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[11px] bg-[#1B3B2E] font-serif text-2xl font-extrabold leading-none text-white">
            m
          </div>
          <h1 className="mt-3.5 text-center text-2xl font-extrabold tracking-tight text-[#111827]">
            {headerTitle}
          </h1>

          {/* Underline Tabs */}
          {!isRecovering && (
            <div className="mt-5 flex justify-center gap-7 border-b border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => switchTab(true)}
                className={`border-b-[2.5px] pb-2.5 text-sm font-bold transition ${
                  isSigningIn
                    ? "border-[#1B3B2E] text-[#1B3B2E]"
                    : "border-transparent text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => switchTab(false)}
                className={`border-b-[2.5px] pb-2.5 text-sm font-bold transition ${
                  !isSigningIn
                    ? "border-[#1B3B2E] text-[#1B3B2E]"
                    : "border-transparent text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                Đăng ký
              </button>
            </div>
          )}

          {/* Inline Error Alert */}
          {inlineAlert && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs leading-relaxed text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{inlineAlert}</span>
            </div>
          )}

          {isRecovering ? (
            <form
              onSubmit={(e) =>
                void (isEnteringOtp
                  ? handleVerifyOtpAndChangePassword(e)
                  : handleSendRecoveryOtp(e))
              }
              className="mt-5 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                  Email tài khoản
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isEnteringOtp}
                  placeholder="email@university.edu.vn"
                  required
                  className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E] disabled:bg-[#F3F4F6]"
                />
              </div>

              {isEnteringOtp && (
                <>
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                      Mã OTP từ email
                    </label>
                    <input
                      type="text"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="Nhập mã OTP 6 chữ số"
                      required
                      className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest outline-none focus:border-[#1B3B2E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                      Mật khẩu mới
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                      Xác nhận mật khẩu mới
                    </label>
                    <input
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEnteringOtp
                  ? "Xác nhận OTP & Đổi mật khẩu"
                  : "Gửi mã OTP đặt lại mật khẩu"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsRecovering(false);
                  setIsEnteringOtp(false);
                  setInlineAlert(null);
                }}
                className="w-full py-1.5 text-center text-xs font-semibold text-[#1B3B2E] hover:underline"
              >
                ← Quay lại Đăng nhập
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => void handleEmailAuth(e)}
              className="mt-5 space-y-4"
            >
              {/* Role Selector (Sign Up only, exact match to demo_app) */}
              {!isSigningIn && (
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                    Vai trò tài khoản
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-[11px] border border-[#E2E8E4] bg-[#F3F6F4] p-1">
                    <button
                      type="button"
                      onClick={() => setSelectedRole("student")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold transition ${
                        selectedRole === "student"
                          ? "bg-[#1B3B2E] text-white shadow-sm"
                          : "text-[#50635D] hover:text-[#111827]"
                      }`}
                    >
                      <GraduationCap className="h-4 w-4" />
                      Sinh viên
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedRole("lecturer")}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold transition ${
                        selectedRole === "lecturer"
                          ? "bg-[#1B3B2E] text-white shadow-sm"
                          : "text-[#50635D] hover:text-[#111827]"
                      }`}
                    >
                      <Presentation className="h-4 w-4" />
                      Giảng viên
                    </button>
                  </div>
                </div>
              )}

              {!isSigningIn && (
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                    Họ và tên
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    required
                    className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@university.edu.vn"
                  autoComplete="email"
                  required
                  className="w-full rounded-[10px] border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[13.5px] font-bold text-[#111827]">
                    Mật khẩu
                  </label>
                  {isSigningIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRecovering(true);
                        setIsEnteringOtp(false);
                        setInlineAlert(null);
                      }}
                      className="text-xs font-semibold text-[#1B3B2E] hover:underline"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={
                      isSigningIn ? "current-password" : "new-password"
                    }
                    required
                    className="w-full rounded-[10px] border border-[#CFD8D3] bg-white py-2.5 pl-3.5 pr-10 text-sm outline-none focus:border-[#1B3B2E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827]"
                    aria-label="Hiện/ẩn mật khẩu"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {!isSigningIn && (
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-bold text-[#111827]">
                    Xác nhận mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                      className="w-full rounded-[10px] border border-[#CFD8D3] bg-white py-2.5 pl-3.5 pr-10 text-sm outline-none focus:border-[#1B3B2E]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827]"
                      aria-label="Hiện/ẩn mật khẩu xác nhận"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#1B3B2E] text-[15px] font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSigningIn ? "Đăng nhập" : "Tạo tài khoản"}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-[#E5E7EB]" />
                <span className="px-3 text-xs text-[#6B7280]">Hoặc</span>
                <div className="flex-1 border-t border-[#E5E7EB]" />
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleGoogleAuth()}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-[10px] border border-[#CFD8D3] bg-white text-sm font-semibold text-[#111827] transition hover:bg-[#F7F8F7] disabled:opacity-60"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                {isSigningIn ? "Tiếp tục với Google" : "Đăng ký với Google"}
              </button>

              {isSigningIn && (
                <p className="text-center text-[11.5px] text-[#6B7280]">
                  <strong className="font-bold text-[#111827]">Lưu ý: </strong>
                  Đăng nhập Google chỉ áp dụng cho tài khoản đã đăng ký.
                </p>
              )}
            </form>
          )}
        </div>
      </main>

      {/* Role Verification Overlay */}
      {isVerifyingRole && (
        <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/30">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-7 py-6 shadow-xl">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
            <p className="text-sm font-medium text-[#111827]">
              {isSigningIn
                ? "Đang kiểm tra tài khoản..."
                : `Đang kiểm tra tài khoản ${selectedRoleLabel}...`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
