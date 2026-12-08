/**
 * Format nullable Date or ISO string into `dd/MM/yyyy HH:mm` local time.
 */
export function formatDateTimeVi(dt?: Date | string | null): string {
  if (!dt) return "Chưa có";
  const date = typeof dt === "string" ? new Date(dt) : dt;
  if (Number.isNaN(date.getTime())) return "Chưa có";
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = String(date.getFullYear());
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${d}/${m}/${y} ${h}:${min}`;
}

/**
 * Convert Date to HTML datetime-local input value (`YYYY-MM-DDTHH:mm`).
 */
export function toDatetimeLocalValue(dt?: Date | null): string {
  if (!dt || Number.isNaN(dt.getTime())) return "";
  const y = String(dt.getFullYear());
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  const h = String(dt.getHours()).padStart(2, "0");
  const min = String(dt.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${h}:${min}`;
}

/**
 * Parse HTML datetime-local input value into local Date.
 */
export function fromDatetimeLocalValue(val: string): Date | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Convert Date to HTML date input value (`YYYY-MM-DD`).
 */
export function toDateInputValue(dt?: Date | null): string {
  if (!dt || Number.isNaN(dt.getTime())) return "";
  const y = String(dt.getFullYear());
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getInitials(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "U";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatCountdown(totalSeconds: number): string {
  const safe = totalSeconds < 0 ? 0 : Math.floor(totalSeconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    const hh = String(hours).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function extractErrorMessage(error: unknown): string {
  if (!error) return "Đã xảy ra lỗi không xác định.";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    return translateAuthError(error.message);
  }
  if (typeof error === "object" && "message" in error) {
    const msg = String((error as { message: unknown }).message);
    return translateAuthError(msg);
  }
  return String(error);
}

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.";
  }
  if (lower.includes("email not confirmed")) {
    return "Tài khoản chưa xác nhận email. Vui lòng kiểm tra hộp thư để xác nhận.";
  }
  if (lower.includes("user already registered")) {
    return "Email này đã được đăng ký trước đó. Vui lòng chuyển sang tab Đăng nhập.";
  }
  if (lower.includes("token has expired") || lower.includes("otp_expired")) {
    return "Mã OTP đã hết hạn hoặc không hợp lệ. Vui lòng gửi lại mã mới.";
  }
  if (lower.includes("password should be at least")) {
    return "Mật khẩu phải có ít nhất 6 ký tự.";
  }
  if (lower.includes("rate limit")) {
    return "Bạn đã thao tác quá nhiều lần. Vui lòng chờ một lát rồi thử lại.";
  }
  return message;
}
