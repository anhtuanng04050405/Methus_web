"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  HelpCircle,
  Loader2,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import { ExamQuestionReviewCard } from "@/components/exam/ExamQuestionReviewCard";
import { InterviewQuestionReviewCard } from "@/components/exam/InterviewReviewWidgets";
import type {
  AssignmentModel,
  ClassModel,
  SubmissionModel,
} from "@/lib/models/domain";
import {
  evaluateQuizSubmission,
  getWrongInterviewRecords,
  getWrongQuestionsFrom,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage, formatDateTimeVi } from "@/lib/utils/format";

export default function StudentAssignmentWrongDetailPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [classModel, setClassModel] = useState<ClassModel | null>(null);
  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [submission, setSubmission] = useState<SubmissionModel | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!profile || !classId || !assignmentId) return;
      try {
        const [cls, a, sub] = await Promise.all([
          classesService.getById(classId),
          assignmentsService.getById(assignmentId),
          submissionsService.getByAssignmentAndStudent({
            assignmentId,
            studentId: profile.id,
          }),
        ]);
        if (!active) return;
        if (!a || !sub) {
          toast.showError("Không tìm thấy dữ liệu bài làm.");
          router.replace(`/sv/cau-sai/${classId}`);
          return;
        }
        setClassModel(cls);
        setAssignment(a);
        setSubmission(sub);
        setIsLoading(false);
      } catch (error) {
        if (!active) return;
        toast.showError(extractErrorMessage(error));
        router.replace(`/sv/cau-sai/${classId}`);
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
  if (!quizData) return null;

  const questions = resolveQuestionsForSubmission(examConfig, quizData);
  const displayNumberByBankId = new Map<number, number>();
  questions.forEach((q, idx) => displayNumberByBankId.set(q.number, idx + 1));

  const wrongQuestions = getWrongQuestionsFrom(quizData, questions);
  const interviewRecords = quizData.interviewRecords;
  const wrongInterviewRecords = getWrongInterviewRecords(quizData);
  const evalResult = evaluateQuizSubmission(
    quizData,
    questions,
    assignment.maxScore
  );
  const effectiveScore = resolveSubmissionScore(
    submission,
    examConfig,
    assignment.maxScore
  );

  const unansweredCount = wrongQuestions.filter((q) => {
    if (isTrueFalseQuestion(q)) {
      const tf = quizData.trueFalseAnswers[String(q.number)];
      return !tf || Object.keys(tf).length === 0;
    }
    return !quizData.answers[String(q.number)]?.trim();
  }).length;
  const pickedWrongCount = wrongQuestions.length - unansweredCount;
  const totalWrongCombined =
    wrongQuestions.length + wrongInterviewRecords.length;

  const courseName = classModel?.course?.name.trim() ?? "";
  const classLabel = courseName
    ? `${courseName} • ${classModel?.name ?? ""}`
    : classModel?.name ?? "";

  return (
    <StudentShell>
      <div className="space-y-5">
        <div>
          <Link
            href={`/sv/cau-sai/${classId}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách bài tập
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
            {assignment.title}
          </h1>
          <p className="text-sm text-[#6B7280]">{classLabel} • Câu sai</p>
        </div>

        {/* Summary Card */}
        <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              className={`text-lg font-extrabold ${
                totalWrongCombined === 0 ? "text-[#15803D]" : "text-[#B91C1C]"
              }`}
            >
              {totalWrongCombined === 0
                ? "Không có câu sai"
                : `Tổng ${totalWrongCombined} câu sai`}
            </h2>
            {effectiveScore != null && (
              <span className="rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#1B3B2E]">
                Điểm: {effectiveScore}/{assignment.maxScore}
              </span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {questions.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đúng {evalResult.correctCount}/{questions.length}
              </span>
            )}
            {pickedWrongCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-bold text-[#B91C1C]">
                <XCircle className="h-3.5 w-3.5" />
                Chọn sai {pickedWrongCount}
              </span>
            )}
            {unansweredCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-3 py-1 text-xs font-bold text-[#6B7280]">
                <HelpCircle className="h-3.5 w-3.5" />
                Chưa chọn {unansweredCount}
              </span>
            )}
            {wrongInterviewRecords.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-bold text-[#B91C1C]">
                <Brain className="h-3.5 w-3.5" />
                Vấn đáp sai {wrongInterviewRecords.length}/
                {interviewRecords.length}
              </span>
            )}
          </div>

          {submission.submittedAt && (
            <p className="mt-3 text-xs text-[#6B7280]">
              Nộp lúc: {formatDateTimeVi(submission.submittedAt)}
            </p>
          )}

          <div className="mt-4">
            <Link
              href={`/sv/lop/${classId}/bai-tap/${assignmentId}/xem-van-dap`}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8E4] bg-white px-4 py-2 text-sm font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
            >
              <Brain className="h-4 w-4" />
              Xem lại vấn đáp & Đánh giá AI
            </Link>
          </div>
        </div>

        {/* Wrong Quiz Questions */}
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#111827]">
            Câu trắc nghiệm sai ({wrongQuestions.length})
          </h2>
          {wrongQuestions.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <CheckCircle2 className="h-7 w-7 shrink-0 text-[#16A34A]" />
              <p className="text-sm font-semibold text-[#111827]">
                Tuyệt vời! Bạn không làm sai câu trắc nghiệm nào trong bài này.
              </p>
            </div>
          ) : (
            wrongQuestions.map((q) => (
              <ExamQuestionReviewCard
                key={q.number}
                question={q}
                displayNumber={displayNumberByBankId.get(q.number) ?? q.number}
                selectedLabel={quizData.answers[String(q.number)]}
                trueFalseSelections={quizData.trueFalseAnswers[String(q.number)]}
              />
            ))
          )}
        </div>

        {/* Wrong Interview Questions */}
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#111827]">
            Câu vấn đáp sai ({wrongInterviewRecords.length})
          </h2>
          {interviewRecords.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Brain className="h-5 w-5 text-[#1B3B2E]" />
                  <h3 className="text-sm font-bold text-[#111827]">
                    Câu vấn đáp sai với AI
                  </h3>
                </div>
                <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-[11.5px] font-bold text-[#B45309]">
                  Đang phát triển
                </span>
              </div>
              <p className="mt-2 text-sm text-[#6B7280]">
                Đang phát triển — Các câu vấn đáp làm sai sẽ hiển thị tại đây
                khi hệ thống vấn đáp AI được tích hợp.
              </p>
            </div>
          ) : wrongInterviewRecords.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <CheckCircle2 className="h-7 w-7 shrink-0 text-[#16A34A]" />
              <p className="text-sm font-semibold text-[#111827]">
                Bạn không làm sai câu vấn đáp nào trong bài này.
              </p>
            </div>
          ) : (
            wrongInterviewRecords.map((rec) => (
              <InterviewQuestionReviewCard key={rec.number} record={rec} />
            ))
          )}
        </div>
      </div>
    </StudentShell>
  );
}
