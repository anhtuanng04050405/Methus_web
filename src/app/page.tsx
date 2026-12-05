"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lock,
  BarChart3,
  MessageSquareText,
  ArrowRight,
  LogIn,
  CheckCircle2,
  XCircle,
  LayoutDashboard,
} from "lucide-react";
import { MethusLogo } from "@/components/ui/MethusLogo";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/components/providers/AuthProvider";
import { isLecturerRole } from "@/lib/models/domain";

const TRIAL_OPTIONS = ["0", "1", "3", "Không tồn tại"];
const TRIAL_CORRECT_INDEX = 2;

export default function LandingPage() {
  const router = useRouter();
  const { session, profile } = useAuth();
  const [trialOpen, setTrialOpen] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [trialSubmitted, setTrialSubmitted] = useState(false);

  const openTrial = () => {
    setSelectedOption(null);
    setTrialSubmitted(false);
    setTrialOpen(true);
  };

  const dashboardHref = profile
    ? isLecturerRole(profile.role)
      ? "/gv"
      : "/sv"
    : "/home";

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111827]">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8E4] bg-[#F7F8F7]/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1040px] items-center justify-between gap-4 px-5">
          <MethusLogo href="/" />
          <div className="flex items-center gap-2.5">
            {session && profile ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#142D23]"
              >
                <LayoutDashboard className="h-4 w-4" />
                Vào không gian của tôi
              </Link>
            ) : (
              <Link
                href="/dang-nhap"
                className="inline-flex items-center gap-2 rounded-xl border border-[#D5DDD8] bg-white px-4 py-2.5 text-sm font-bold text-[#111827] transition hover:border-[#1B3B2E] hover:text-[#1B3B2E]"
              >
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1040px] px-5 pb-16 pt-6">
        {/* Hero Banner */}
        <section className="grid items-center gap-8 rounded-[24px] bg-[#1B3B2E] p-7 text-white md:grid-cols-[1.15fr_0.85fr] md:p-11">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-[#C5E49A] uppercase">
              GIẢI TÍCH & ĐẠI SỐ
            </p>
            <h1 className="mt-3 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
              Ôn đúng chỗ hổng.
            </h1>
            <p className="mt-3.5 max-w-md text-[15px] leading-relaxed text-[#D5E2DC]">
              Luyện thi tập trung, chẩn đoán lỗ hổng và hỏi đáp có kiểm duyệt cho
              Toán đại cương.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href={session && profile ? dashboardHref : "/dang-nhap"}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4F077] px-5 py-3 text-sm font-bold text-[#111827] transition hover:bg-[#C5E65E]"
              >
                Bắt đầu
                <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={openTrial}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#111827] transition hover:bg-[#EDF6ED]"
              >
                Thi thử
              </button>
            </div>
          </div>

          {/* Right visual summary card (clean web presentation) */}
          <div className="rounded-2xl bg-[#F8FBF2] p-5 text-[#111827] shadow-[8px_8px_0_#2A5546]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-[#50635D] uppercase">
                Quy trình học tập Methus
              </span>
              <span className="rounded-md bg-[#E6F3DF] px-2 py-0.5 text-[11px] font-bold text-[#1B3B2E]">
                Trắc nghiệm & Vấn đáp
              </span>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[#DCE5D8] bg-white px-3.5 py-2.5">
                <span className="font-bold text-[#1B3B2E]">1. Thi tập trung</span>
                <span className="text-[#6B7280]">Đếm ngược & Chống chuyển tab</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#DCE5D8] bg-white px-3.5 py-2.5">
                <span className="font-bold text-[#1B3B2E]">2. Vấn đáp AI</span>
                <span className="text-[#6B7280]">Kiểm tra hiểu bản chất</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#C9DEC2] bg-[#EDF6ED] px-3.5 py-2.5">
                <span className="font-bold text-[#1B3B2E]">3. Ôn câu sai</span>
                <span className="font-semibold text-[#15803D]">
                  Tổng hợp theo từng lớp học
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Tính năng chính */}
        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-[#111827]">
            Tính năng chính
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="flex flex-col rounded-[18px] border border-[#E2E8E4] bg-white p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D9E2DC] bg-[#F3F6F4] text-[#1B3B2E]">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-[#111827]">
                    Thi Tập trung
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Toàn màn hình & Phát hiện khi thoát ra ngoài
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col rounded-[18px] border border-[#E2E8E4] bg-white p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D9E2DC] bg-[#F3F6F4] text-[#1B3B2E]">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-[#111827]">
                    Năng lực lớp
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Gợi ý trọng tâm ôn tập
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col rounded-[18px] border border-[#E2E8E4] bg-white p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D9E2DC] bg-[#F3F6F4] text-[#1B3B2E]">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-[#111827]">
                    Hỏi đáp
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Gửi câu hỏi chuẩn hóa
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-[#EDF2EE] bg-[#F8FAF9] p-2.5">
                <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                  <span className="flex-1 rounded-lg border border-[#E2E8E4] bg-white px-2 py-1.5 text-center text-[#111827]">
                    SV gửi
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                  <span className="flex-1 rounded-lg bg-[#FEF3C7] px-2 py-1.5 text-center text-[#92400E]">
                    GV duyệt
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                  <span className="flex-1 rounded-lg bg-[#DCFCE7] px-2 py-1.5 text-center text-[#166534]">
                    Lớp xem
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Đánh giá */}
        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-[#111827]">Đánh giá</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {[
              {
                quote:
                  "“Thi tập trung giúp mình không mở tab khác khi làm đề Giải tích.”",
                author: "Minh Anh",
                role: "SV Kỹ thuật",
              },
              {
                quote:
                  "“Mục Hỏi đáp gọn, chỉ hiện câu đã được giảng viên duyệt nên dễ tra.”",
                author: "Hoàng Nam",
                role: "SV Năm 1",
              },
              {
                quote:
                  "“Biểu đồ năng lực lớp giúp cả lớp tập trung ôn đúng phần Khử Gauss.”",
                author: "Ngọc Hân",
                role: "SV KHDL",
              },
            ].map((item) => (
              <div
                key={item.author}
                className="flex flex-col justify-between rounded-[18px] border border-[#E2E8E4] bg-white p-5"
              >
                <p className="text-[13.5px] leading-relaxed text-[#111827]">
                  {item.quote}
                </p>
                <p className="mt-4 text-xs text-[#6B7280]">
                  <strong className="font-bold text-[#111827]">
                    {item.author}
                  </strong>{" "}
                  · {item.role}
                </p>
              </div>
            ))}
          </div>
        </section>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8E4] pt-5 text-xs text-[#6B7280]">
          <span>Methus · Ôn đúng chỗ hổng</span>
          <span>Toán đại cương — Sinh viên & Giảng viên</span>
        </footer>
      </main>

      {/* Quick Trial Modal */}
      <Modal
        open={trialOpen}
        onClose={() => setTrialOpen(false)}
        title="Thi thử nhanh"
        subtitle="Trải nghiệm 1 câu hỏi Giải tích"
      >
        <div className="space-y-3">
          <p className="text-[15.5px] font-semibold text-[#111827]">
            Câu hỏi: Tính giới hạn lim(x→0) sin(3x) / x =
          </p>

          <div className="space-y-2">
            {TRIAL_OPTIONS.map((opt, idx) => {
              const isSelected = selectedOption === idx;
              const isRight = idx === TRIAL_CORRECT_INDEX;
              let cls = "border-[#E2E8E4] bg-white hover:border-[#1B3B2E]";
              if (trialSubmitted && isRight) {
                cls = "border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]";
              } else if (trialSubmitted && isSelected && !isRight) {
                cls = "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]";
              } else if (isSelected) {
                cls = "border-[#1B3B2E] bg-[#EDF6ED] text-[#1B3B2E]";
              }

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={trialSubmitted}
                  onClick={() => setSelectedOption(idx)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${cls}`}
                >
                  <span className="font-bold">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {trialSubmitted && (
            <div
              className={`flex items-start gap-2.5 rounded-xl p-3 text-sm ${
                selectedOption === TRIAL_CORRECT_INDEX
                  ? "bg-[#DCFCE7] text-[#14532D]"
                  : "bg-[#FEF2F2] text-[#991B1B]"
              }`}
            >
              {selectedOption === TRIAL_CORRECT_INDEX ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <p>
                {selectedOption === TRIAL_CORRECT_INDEX
                  ? "Chính xác! lim(x→0) sin(3x)/x = 3 · lim(u→0) sin(u)/u = 3."
                  : "Chưa đúng. Đáp án đúng là C (3), do sin(3x)/x = 3·sin(3x)/(3x) → 3."}
              </p>
            </div>
          )}

          <div className="pt-2">
            {!trialSubmitted ? (
              <button
                type="button"
                disabled={selectedOption === null}
                onClick={() => setTrialSubmitted(true)}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-50"
              >
                Kiểm tra đáp án
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTrialOpen(false);
                  router.push("/dang-nhap");
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23]"
              >
                <LogIn className="h-4 w-4" />
                Đăng nhập để lưu tiến độ & luyện thêm
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
