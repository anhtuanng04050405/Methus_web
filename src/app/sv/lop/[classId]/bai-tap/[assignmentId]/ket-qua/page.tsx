"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import { ExamQuestionReviewCard } from "@/components/exam/ExamQuestionReviewCard";
import { AiEvaluationCard } from "@/components/exam/InterviewReviewWidgets";
import type { AssignmentModel, SubmissionModel } from "@/lib/models/domain";
import {
  SUBMIT_REASON_LEFT_SCREEN,
  evaluateQuizSubmission,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage, formatDateTimeVi } from "@/lib/utils/format";

export default function StudentExamResultPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [submission, setSubmission] = useState<SubmissionModel | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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
          toast.showError("Không tìm thấy kết quả bài làm.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }
        const quiz = resolveQuizDataFromSubmission(sub);
        if (quiz && !quiz.interviewCompleted) {
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/van-dap`);
          return;
        }
        setAssignment(a);
        setSubmission(sub);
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

  if (isLoading || !assignment || !submission) {
    return (
      <StudentShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
        </div>
      </StudentShell>
    );
  }

  const examConfig = parseAssignmentExamConfig(assignment);
  const quizData = resolveQuizDataFromSubmission(submission);
  const questions = resolveQuestionsForSubmission(examConfig, quizData);
  const evalResult = quizData
    ? evaluateQuizSubmission(quizData, questions, assignment.maxScore)
    : null;
  const effectiveScore = resolveSubmissionScore(
    submission,
    examConfig,
    assignment.maxScore
  );
  const wasLeftScreen = quizData?.submitReason === SUBMIT_REASON_LEFT_SCREEN;
  const wasAutoSubmitted = quizData?.autoSubmitted ?? false;

  return (
    <StudentShell>
      <div className="space-y-5">
        <div>
          <Link
            href={`/sv/lop/${classId}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại lớp học
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
            Kết quả kíp thi
          </h1>
          <p className="text-sm text-[#6B7280]">{assignment.title}</p>
        </div>

        {/* Score Summary Card */}
        <div className="rounded-2xl border border-[#E2E8E4] bg-white p-6 text-center">
          <p className="text-sm font-semibold text-[#6B7280]">
            Điểm bài thi của bạn
          </p>
          <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#1B3B2E]">
            {effectiveScore != null
              ? `${effectiveScore} / ${assignment.maxScore}`
              : "Chờ chấm"}
          </p>

          {evalResult && evalResult.totalQuestions > 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đúng {evalResult.correctCount}/{evalResult.totalQuestions} câu
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-3 py-1 text-xs font-bold text-[#111827]">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Đã làm {evalResult.answeredCount}/{evalResult.totalQuestions} câu
              </span>
            </div>
          )}

          <p className="mt-3 text-xs text-[#6B7280]">
            Thời gian nộp: {formatDateTimeVi(submission.submittedAt)}
            {wasLeftScreen
              ? " • Tự nộp do thoát màn hình"
              : wasAutoSubmitted
                ? " • Tự động thu bài"
                : ""}
          </p>

          {submission.feedback && submission.feedback.trim() && (
            <div className="mt-4 rounded-xl border border-[#E2E8E4] bg-[#F9FAFB] p-3 text-left text-sm text-[#111827]">
              <strong>Nhận xét của giảng viên:</strong>{" "}
              {submission.feedback.trim()}
            </div>
          )}

          {quizData?.interviewCompleted && (
            <div className="mt-4">
              <Link
                href={`/sv/lop/${classId}/bai-tap/${assignmentId}/xem-van-dap`}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8E4] bg-white px-4 py-2 text-sm font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
              >
                <Brain className="h-4 w-4" />
                Xem lại vấn đáp
              </Link>
            </div>
          )}
        </div>

        <AiEvaluationCard
          aiSummary={quizData?.interviewAiSummary}
          description="Đang phát triển — Đánh giá của AI về bài làm và mức độ hiểu bài của bạn đang được phát triển."
        />

        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#111827]">
            Chi tiết bài làm của bạn
          </h2>
          {quizData && questions.length > 0 ? (
            questions.map((q, idx) => (
              <ExamQuestionReviewCard
                key={`${q.number}-${idx}`}
                question={q}
                displayNumber={idx + 1}
                selectedLabel={quizData.answers[String(q.number)]}
                trueFalseSelections={quizData.trueFalseAnswers[String(q.number)]}
              />
            ))
          ) : (
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5 text-sm text-[#111827]">
              {submission.content && <p>{submission.content}</p>}
              {submission.fileUrl && (
                <p className="mt-2">Tệp đính kèm: {submission.fileUrl}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </StudentShell>
  );
}
