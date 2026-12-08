"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { LatexText } from "@/components/ui/LatexText";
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

  const imgs = record.images ?? [];
  const isEssayMode = record.mode === "convert_essay" || imgs.length > 0;
  const answerText = (record.ocrText || record.studentAnswer)?.trim() || "";
  const hasStudentAnswer = answerText.length > 0;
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
        <div className="text-[14.5px] leading-snug text-[#111827]">
          <span className="font-bold text-[#1B3B2E]">
            Câu vấn đáp {record.number}
            {record.topic ? ` (${record.topic})` : ""}.{" "}
          </span>
          <span className="font-normal">
            <LatexText text={record.question} />
          </span>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${badgeCls}`}
        >
          {badgeLabel}
        </span>
      </div>

      {record.subStatements && record.subStatements.length > 0 && (
        <div className="mt-3 space-y-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFDF5] p-3">
          <p className="text-[11px] font-bold text-[#92400E]">
            Tự luận {record.subStatements.length} ý (từ câu Đúng/Sai):
          </p>
          {record.subStatements.map((st) => (
            <div
              key={st.label}
              className="flex items-start gap-2 text-xs text-[#111827]"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FEF3C7] text-[10.5px] font-extrabold text-[#92400E]">
                {st.label}
              </span>
              <div className="min-w-0 flex-1 leading-snug">
                <LatexText text={st.text} />
              </div>
            </div>
          ))}
        </div>
      )}

      {isEssayMode ? (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3">
            <p className="mb-2 text-[11px] font-bold text-[#6B7280]">
              Ảnh bài viết tay đã nộp ({imgs.length} ảnh)
            </p>
            {imgs.length > 0 ? (
              <div
                className={`grid gap-2 ${
                  imgs.length > 1 ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                {imgs.map((img, idx) => (
                  <a
                    key={img.id || idx}
                    href={img.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="relative block overflow-hidden rounded-lg border border-[#DCE4DF] bg-white"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.imageUrl}
                      alt={`Câu vấn đáp ${record.number} - Ảnh ${idx + 1}`}
                      className="max-h-48 w-full object-contain"
                    />
                    {imgs.length > 1 && (
                      <span className="absolute top-1.5 left-1.5 rounded bg-[#1B3B2E]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Ảnh {idx + 1}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">
                Chưa tải ảnh
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#C8DEC1] bg-[#EDF6ED]/40 p-3">
            <p className="mb-2 text-[11px] font-bold text-[#15803D]">
              Bản đọc công thức OCR đã xác nhận
            </p>
            <div className="rounded-lg border border-[#E5EAE7] bg-white p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#111827]">
              {hasStudentAnswer ? answerText : "(Không có nội dung OCR)"}
            </div>
            {hasFeedback && (
              <p className="mt-2 text-xs text-[#50635D]">
                {record.aiFeedback!.trim()}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div
          className={`mt-3 rounded-xl border p-3 text-[13px] ${
            isCorrect === false
              ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
              : "border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
          }`}
        >
          <span className="font-semibold">{actorLabel}:</span>{" "}
          {hasStudentAnswer ? (
            <span className="whitespace-pre-wrap">
              <LatexText text={answerText} />
            </span>
          ) : (
            "Chưa có câu trả lời"
          )}
        </div>
      )}

      {hasExpectedAnswer && (
        <div className="mt-2 rounded-xl border border-[#86EFAC] bg-[#EDF6ED] p-3 text-[13px] text-[#14532D]">
          <span className="font-semibold">Đáp án / Gợi ý chuẩn:</span>{" "}
          <LatexText text={record.expectedAnswer!.trim()} />
        </div>
      )}

      {!isEssayMode && hasFeedback && (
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
