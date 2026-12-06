"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import type { AssignmentModel, SubmissionModel } from "@/lib/models/domain";
import type { InterviewQuestionRecord } from "@/lib/models/interview";
import {
  SUBMIT_REASON_LEFT_SCREEN,
  encodeQuizSubmissionContent,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { interviewAnswersService } from "@/lib/services/interview-answers";
import { extractErrorMessage } from "@/lib/utils/format";

export default function StudentExamInterviewPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const searchParams = useSearchParams();
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const justSubmitted = searchParams.get("justSubmitted") === "1";
  const autoSubmittedParam = searchParams.get("auto") === "1";
  const reasonParam = searchParams.get("reason");

  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [submission, setSubmission] = useState<SubmissionModel | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const completedRef = useRef(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!profile || !assignmentId) return;
      try {
        const [a, sub] = await Promise.all([
          assignmentsService.getById(assignmentId),
          submissionsService.getByAssignmentAndStudent({
            assignmentId,
            studentId: profile.id,
          }),
        ]);
        if (!active) return;
        if (!a || !sub) {
          toast.showError("Không tìm thấy bài nộp.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }
        const parsed = resolveQuizDataFromSubmission(sub);
        if (parsed?.interviewCompleted) {
          completedRef.current = true;
          router.replace(`/sv/lop/${classId}`);
          return;
        }
        setAssignment(a);
        setSubmission(sub);
        if (parsed?.interviewRecords && parsed.interviewRecords.length > 0) {
          setAnswerText(parsed.interviewRecords[0].studentAnswer ?? "");
        }
        setIsLoading(false);
      } catch (error) {
        if (!active) return;
        toast.showError(extractErrorMessage(error));
        router.replace(`/sv/lop/${classId}`);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [assignmentId, classId, profile, router, toast]);

  // Block leaving before completing interview
  useEffect(() => {
    if (isLoading) return;
    const handlePopState = () => {
      if (!completedRef.current) {
        window.history.pushState(null, "", window.location.href);
        toast.showError(
          "Bạn bắt buộc phải hoàn thành phần vấn đáp trước khi thoát."
        );
      }
    };
    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isLoading, toast]);

  const handleComplete = async () => {
    if (!assignment || !submission || isSaving) return;
    setIsSaving(true);
    try {
      const now = new Date();
      const parsed = resolveQuizDataFromSubmission(submission) ?? {
        answers: {},
        trueFalseAnswers: {},
        selectedQuestionNumbers: [],
        note: "",
        autoSubmitted: false,
        interviewCompleted: false,
        interviewRecords: [],
      };

      const trimmed = answerText.trim();
      let nextRecords: InterviewQuestionRecord[] = parsed.interviewRecords;
      if (trimmed.length > 0) {
        const record: InterviewQuestionRecord = {
          submissionId: submission.id,
          number: 1,
          question: "Đang phát triển",
          studentAnswer: trimmed,
        };
        nextRecords =
          nextRecords.length === 0
            ? [record]
            : [
                {
                  ...nextRecords[0],
                  question: "Đang phát triển",
                  studentAnswer: trimmed,
                },
                ...nextRecords.slice(1),
              ];

        await interviewAnswersService.upsertAnswers({
          submissionId: submission.id,
          records: nextRecords,
        });
      }

      const updatedData = {
        ...parsed,
        interviewCompleted: true,
        interviewCompletedAt: now,
        interviewRecords: nextRecords,
      };

      await submissionsService.update(submission.id, {
        content: encodeQuizSubmissionContent(updatedData),
        interviewCompleted: true,
        interviewCompletedAt: now,
      });

      completedRef.current = true;
      toast.showSuccess("Đã hoàn thành vấn đáp và mở khoá điểm bài làm!");
      router.replace(`/sv/lop/${classId}`);
    } catch (error) {
      setIsSaving(false);
      toast.showError(
        `Không thể hoàn thành vấn đáp: ${extractErrorMessage(error)}`
      );
    }
  };

  if (isLoading || !assignment || !submission) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">Đang tải phiên vấn đáp...</p>
      </div>
    );
  }

  const quizData = resolveQuizDataFromSubmission(submission);
  const effectiveReason = reasonParam ?? quizData?.submitReason;
  const wasLeftScreen = effectiveReason === SUBMIT_REASON_LEFT_SCREEN;
  const wasAutoSubmitted =
    autoSubmittedParam || (quizData?.autoSubmitted ?? false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8F7]">
      <header className="border-b border-[#E2E8E4] bg-white px-5 py-4">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-lg font-extrabold text-[#111827]">Vấn đáp AI</h1>
          <p className="text-xs text-[#6B7280]">{assignment.title}</p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 py-10">
        {justSubmitted && (
          <div
            className={`mb-4 flex items-start gap-2.5 rounded-2xl border p-4 text-sm font-semibold ${
              wasLeftScreen
                ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]"
                : wasAutoSubmitted
                  ? "border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]"
            }`}
          >
            {wasLeftScreen ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            ) : wasAutoSubmitted ? (
              <Clock className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            )}
            <span>
              {wasLeftScreen
                ? "Phát hiện thoát màn hình làm bài — hệ thống đã tự động nộp bài. Vui lòng hoàn thành phần vấn đáp để xem điểm."
                : wasAutoSubmitted
                  ? "Đã hết thời gian làm bài — hệ thống đã tự động thu bài. Vui lòng hoàn thành phần vấn đáp để xem điểm."
                  : "Đã nộp bài trắc nghiệm thành công! Vui lòng hoàn thành phần vấn đáp để xem điểm bài làm."}
            </span>
          </div>
        )}

        <div className="rounded-[20px] border border-[#E2E8E4] bg-white p-7 text-center shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EDF6ED] text-[#1B3B2E]">
            <Brain className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-[#111827]">
            Vấn đáp AI kiểm tra hiểu bài
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
            Khu vực vấn đáp thông minh bằng AI dành cho kỹ sư AI tích hợp. Bạn
            có thể ghi nhanh phần giải thích bên dưới (nếu muốn) rồi nhấn
            &quot;Hoàn thành&quot; để lưu bài làm vấn đáp và mở khoá điểm.
          </p>

          <div className="mt-5 text-left">
            <label className="mb-1.5 block text-xs font-bold text-[#111827]">
              Phần trả lời / giải thích vấn đáp (tuỳ chọn)
            </label>
            <textarea
              rows={4}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Nhập lập luận hoặc giải thích cách làm bài của bạn để giảng viên xem lại..."
              className="w-full rounded-xl border border-[#E2E8E4] bg-[#F9FAFB] p-3.5 text-sm text-[#111827] outline-none focus:border-[#1B3B2E] focus:bg-white"
            />
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleComplete()}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-[15px] font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Hoàn thành
          </button>
        </div>
      </main>
    </div>
  );
}
