"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type { InterviewQuestionRecord } from "@/lib/models/interview";

export function AiEvaluationCard({
  aiSummary,
  description = "Tính năng phân tích và nhận xét chi tiết bằng AI đang được phát triển.",
}: {
  aiSummary?: string | null;
  description?: string;
}) {
  const hasSummary = Boolean(aiSummary && aiSummary.trim().length > 0);

  return (
    <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#1B3B2E]" />
          <h3 className="text-[15.5px] font-bold text-[#111827]">
            Đánh giá của AI
          </h3>
        </div>
        {!hasSummary && (
          <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-[11.5px] font-bold text-[#B45309]">
            Đang phát triển
          </span>
        )}
      </div>
      <p
        className={`mt-2.5 text-[13.5px] leading-relaxed ${
          hasSummary ? "text-[#111827]" : "text-[#6B7280]"
        }`}
      >
        {hasSummary ? aiSummary!.trim() : description}
      </p>
    </div>
  );
}

export function InterviewQuestionReviewCard({
  record,
  actorLabel = "Câu trả lời của bạn",
}: {
  record: InterviewQuestionRecord;
  actorLabel?: string;
}) {
  const isCorrect = record.isCorrect;
  const badgeCls =
    isCorrect == null
      ? "bg-[#F3F4F6] text-[#6B7280]"
      : isCorrect
        ? "bg-[#DCFCE7] text-[#15803D]"
        : "bg-[#FEE2E2] text-[#B91C1C]";
  const badgeLabel =
    isCorrect == null ? "Đã ghi nhận" : isCorrect ? "Đúng" : "Sai";

  const hasStudentAnswer = Boolean(
    record.studentAnswer && record.studentAnswer.trim()
  );
  const hasExpectedAnswer = Boolean(
    record.expectedAnswer && record.expectedAnswer.trim()
  );
  const hasFeedback = Boolean(record.aiFeedback && record.aiFeedback.trim());
  const hasLecturerFeedback = Boolean(
    record.lecturerFeedback && record.lecturerFeedback.trim()
  );

  return (
    <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[14.5px] leading-snug text-[#111827]">
          <span className="font-bold text-[#1B3B2E]">
            Câu vấn đáp {record.number}.{" "}
          </span>
          <span className="font-semibold">{record.question}</span>
        </p>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${badgeCls}`}
        >
          {badgeLabel}
        </span>
      </div>

      <div
        className={`mt-3 rounded-xl border p-3 text-[13px] ${
          isCorrect === false
            ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
            : "border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
        }`}
      >
        {actorLabel}:{" "}
        {hasStudentAnswer
          ? record.studentAnswer!.trim()
          : "Chưa có câu trả lời"}
      </div>

      {hasExpectedAnswer && (
        <div className="mt-2 rounded-xl border border-[#86EFAC] bg-[#EDF6ED] p-3 text-[13px] text-[#14532D]">
          Đáp án / Gợi ý chuẩn: {record.expectedAnswer!.trim()}
        </div>
      )}

      {hasFeedback && (
        <p className="mt-2 text-xs leading-relaxed text-[#6B7280]">
          Nhận xét AI: {record.aiFeedback!.trim()}
        </p>
      )}

      {hasLecturerFeedback && (
        <p className="mt-2 text-xs font-semibold leading-relaxed text-[#1B3B2E]">
          Nhận xét Giảng viên: {record.lecturerFeedback!.trim()}
        </p>
      )}
    </div>
  );
}
