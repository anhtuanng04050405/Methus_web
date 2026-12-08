"use client";

import React from "react";
import {
  type ExamQuestion,
  getCorrectLabel,
  isTrueFalseQuestion,
} from "@/lib/models/exam";
import { LatexText } from "@/components/ui/LatexText";

interface ExamQuestionReviewCardProps {
  question: ExamQuestion;
  displayNumber?: number;
  selectedLabel?: string | null;
  trueFalseSelections?: Record<string, boolean> | null;
  viewerRole?: "student" | "lecturer";
}

export function ExamQuestionReviewCard({
  question,
  displayNumber,
  selectedLabel,
  trueFalseSelections,
  viewerRole = "student",
}: ExamQuestionReviewCardProps) {
  const shownNumber = displayNumber ?? question.number;
  const actorLabel = viewerRole === "lecturer" ? "Học sinh chọn" : "Bạn chọn";

  if (isTrueFalseQuestion(question)) {
    const total = question.options.length;
    let matchedCount = 0;
    let answeredCount = 0;
    for (const opt of question.options) {
      const pick = trueFalseSelections?.[opt.label.toUpperCase()];
      if (typeof pick === "boolean") {
        answeredCount++;
        if (pick === opt.isCorrect) matchedCount++;
      }
    }
    const allRight = total > 0 && matchedCount === total;

    return (
      <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 text-[14.5px] leading-relaxed text-[#111827]">
            <LatexText
              text={question.question}
              prefix={
                <span className="font-bold text-[#1B3B2E]">
                  Câu {shownNumber}.{" "}
                </span>
              }
            />
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${
              answeredCount === 0
                ? "bg-[#F3F4F6] text-[#6B7280]"
                : allRight
                  ? "bg-[#DCFCE7] text-[#15803D]"
                  : "bg-[#FEE2E2] text-[#B91C1C]"
            }`}
          >
            {answeredCount === 0
              ? "Chưa chọn"
              : `Đúng ${matchedCount}/${total} ý`}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {question.options.map((opt) => {
            const pick = trueFalseSelections?.[opt.label.toUpperCase()];
            const hasPick = typeof pick === "boolean";
            const isMatched = hasPick && pick === opt.isCorrect;

            const boxStyle = !hasPick
              ? "border-[#E5E7EB] bg-[#F9FAFB]"
              : isMatched
                ? "border-[#86EFAC] bg-[#EDF6ED]"
                : "border-[#FCA5A5] bg-[#FEF2F2]";

            return (
              <div
                key={opt.label}
                className={`rounded-xl border px-3 py-2.5 ${boxStyle}`}
              >
                <div className="text-[13.5px] text-[#111827]">
                  <LatexText
                    text={opt.text}
                    prefix={
                      <span className="font-semibold">{opt.label}. </span>
                    }
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs font-bold">
                  <span className="text-[#15803D]">
                    Đáp án: {opt.isCorrect ? "Đúng" : "Sai"}
                  </span>
                  <span
                    className={
                      !hasPick
                        ? "text-[#6B7280]"
                        : isMatched
                          ? "text-[#15803D]"
                          : "text-[#B91C1C]"
                    }
                  >
                    •{" "}
                    {hasPick
                      ? `${actorLabel}: ${pick ? "Đúng" : "Sai"}`
                      : "Chưa chọn"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const picked = selectedLabel?.trim().toUpperCase() || null;
  const right = getCorrectLabel(question)?.trim().toUpperCase() || null;
  const isCorrect = Boolean(picked && right && picked === right);

  return (
    <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 text-[14.5px] leading-relaxed text-[#111827]">
          <LatexText
            text={question.question}
            prefix={
              <span className="font-bold text-[#1B3B2E]">
                Câu {shownNumber}.{" "}
              </span>
            }
          />
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${
            !picked
              ? "bg-[#F3F4F6] text-[#6B7280]"
              : isCorrect
                ? "bg-[#DCFCE7] text-[#15803D]"
                : "bg-[#FEE2E2] text-[#B91C1C]"
          }`}
        >
          {!picked ? "Chưa chọn" : isCorrect ? "Đúng" : "Sai"}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {question.options.map((opt) => {
          const isPicked = picked === opt.label.trim().toUpperCase();
          const isRight = opt.isCorrect;

          let containerCls = "border-[#E5E7EB] bg-[#F9FAFB]";
          if (isRight) {
            containerCls = "border-[#86EFAC] bg-[#EDF6ED]";
          } else if (isPicked && !isRight) {
            containerCls = "border-[#FCA5A5] bg-[#FEF2F2]";
          }

          const circleCls = isRight
            ? "border-[#16A34A] bg-[#16A34A] text-white"
            : isPicked
              ? "border-[#DC2626] bg-[#DC2626] text-white"
              : "border-[#E2E8E4] bg-white text-[#111827]";

          return (
            <div
              key={opt.label}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 ${containerCls}`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${circleCls}`}
              >
                {opt.label}
              </span>
              <div
                className={`min-w-0 flex-1 text-[13.5px] text-[#111827] ${
                  isRight || isPicked ? "font-semibold" : ""
                }`}
              >
                <LatexText text={opt.text} />
              </div>
              {isPicked && (
                <span
                  className={`shrink-0 text-[11.5px] font-bold ${
                    isRight ? "text-[#15803D]" : "text-[#B91C1C]"
                  }`}
                >
                  {actorLabel}
                </span>
              )}
              {isRight && !isPicked && (
                <span className="shrink-0 text-[11.5px] font-bold text-[#15803D]">
                  Đáp án đúng
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
