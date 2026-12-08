"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Brain, CheckCircle2, Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import {
  AiEvaluationCard,
  InterviewQuestionReviewCard,
} from "@/components/exam/InterviewReviewWidgets";
import type { AssignmentModel, SubmissionModel } from "@/lib/models/domain";
import {
  getExamScoreAllocation,
  getWrongInterviewRecords,
  parseAssignmentExamConfig,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage } from "@/lib/utils/format";

export default function StudentInterviewReviewPage() {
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
          toast.showError("Không tìm thấy dữ liệu vấn đáp.");
          router.replace(`/sv/lop/${classId}`);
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
  const scoreAlloc = getExamScoreAllocation(examConfig, assignment.maxScore);
  const vivaMax =
    scoreAlloc.vivaMaxScore > 0
      ? scoreAlloc.vivaMaxScore
      : assignment.maxScore;
  const quizData = resolveQuizDataFromSubmission(submission);
  const interviewScore = quizData?.interviewScore;
  const interviewRecords = quizData?.interviewRecords ?? [];
  const wrongCount = getWrongInterviewRecords(quizData).length;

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
            Xem lại vấn đáp
          </h1>
          <p className="text-sm text-[#6B7280]">{assignment.title}</p>
        </div>

        <div className="rounded-2xl border border-[#E2E8E4] bg-white p-6 text-center">
          <p className="text-sm font-semibold text-[#6B7280]">
            Điểm vấn đáp của bạn
          </p>
          <p className="mt-2 text-3xl font-extrabold text-[#1B3B2E]">
            {interviewScore != null
              ? `${interviewScore} / ${vivaMax}`
              : "Chờ AI / GV chấm"}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Đã hoàn thành vấn đáp
            </span>
            {interviewRecords.length > 0 && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  wrongCount > 0
                    ? "bg-[#FEE2E2] text-[#B91C1C]"
                    : "bg-[#EDF6ED] text-[#15803D]"
                }`}
              >
                {wrongCount > 0
                  ? `Sai ${wrongCount}/${interviewRecords.length} câu vấn đáp`
                  : `Đúng ${interviewRecords.length}/${interviewRecords.length} câu vấn đáp`}
              </span>
            )}
          </div>
        </div>

        <AiEvaluationCard
          aiSummary={quizData?.interviewAiSummary}
          description="Đang phát triển — Đánh giá tổng quan của AI về phần vấn đáp sẽ hiển thị tại đây sau khi kỹ sư AI tích hợp."
        />

        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#111827]">
            Chi tiết câu hỏi vấn đáp
          </h2>
          {interviewRecords.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-7 text-center">
              <Brain className="mx-auto h-10 w-10 text-[#1B3B2E]" />
              <span className="mt-3 inline-block rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3 py-0.5 text-xs font-bold text-[#B45309]">
                Đang phát triển
              </span>
              <p className="mt-2.5 text-sm text-[#6B7280]">
                Lịch sử các câu hỏi và câu trả lời vấn đáp với AI đang được phát
                triển.
              </p>
            </div>
          ) : (
            interviewRecords.map((rec) => (
              <InterviewQuestionReviewCard key={rec.number} record={rec} />
            ))
          )}
        </div>
      </div>
    </StudentShell>
  );
}
