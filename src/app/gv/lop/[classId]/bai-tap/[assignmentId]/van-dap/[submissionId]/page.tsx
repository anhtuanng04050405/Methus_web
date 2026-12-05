"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Edit3, Loader2, MessageSquare } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import { Modal } from "@/components/ui/Modal";
import {
  AiEvaluationCard,
  InterviewQuestionReviewCard,
} from "@/components/exam/InterviewReviewWidgets";
import {
  type AssignmentModel,
  type SubmissionModel,
  getStudentCodeText,
} from "@/lib/models/domain";
import type { InterviewQuestionRecord } from "@/lib/models/interview";
import {
  encodeQuizSubmissionContent,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { interviewAnswersService } from "@/lib/services/interview-answers";
import { extractErrorMessage, formatDateTimeVi } from "@/lib/utils/format";

export default function LecturerInterviewReviewPage() {
  const params = useParams<{
    classId: string;
    assignmentId: string;
    submissionId: string;
  }>();
  const { classId, assignmentId, submissionId } = params;
  const toast = useToast();

  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [submission, setSubmission] = useState<SubmissionModel | null>(null);
  const [records, setRecords] = useState<InterviewQuestionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Score modal
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const [scoreDraft, setScoreDraft] = useState("");

  // Single question review modal
  const [reviewRecord, setReviewRecord] =
    useState<InterviewQuestionRecord | null>(null);
  const [isCorrectDraft, setIsCorrectDraft] = useState<boolean | null>(null);
  const [expectedDraft, setExpectedDraft] = useState("");
  const [feedbackDraft, setFeedbackDraft] = useState("");

  const loadData = useCallback(async () => {
    if (!assignmentId || !submissionId) return;
    setIsLoading(true);
    try {
      const [a, sub, sqlRecords] = await Promise.all([
        assignmentsService.getById(assignmentId),
        submissionsService.getById(submissionId),
        interviewAnswersService.getBySubmission(submissionId),
      ]);
      setAssignment(a);
      setSubmission(sub);
      if (sub) {
        const resolved = resolveQuizDataFromSubmission(sub);
        setRecords(
          sqlRecords.length > 0
            ? sqlRecords
            : resolved?.interviewRecords ?? []
        );
      }
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [assignmentId, submissionId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignment || !submission) return;
    const score = Number.parseFloat(scoreDraft.trim());
    if (Number.isNaN(score) || score < 0 || score > assignment.maxScore) {
      toast.showError(`Nhập điểm từ 0 đến ${assignment.maxScore}`);
      return;
    }

    setIsSaving(true);
    try {
      const resolved = resolveQuizDataFromSubmission(submission) ?? {
        answers: {},
        trueFalseAnswers: {},
        selectedQuestionNumbers: [],
        note: "",
        autoSubmitted: false,
        interviewCompleted: true,
        interviewRecords: [],
      };
      const updatedData = {
        ...resolved,
        interviewCompleted: true,
        interviewScore: score,
        interviewRecords: records,
      };
      const updatedSub = await submissionsService.update(submission.id, {
        content: encodeQuizSubmissionContent(updatedData),
        interviewCompleted: true,
        interviewScore: score,
      });
      setSubmission(updatedSub);
      setScoreModalOpen(false);
      toast.showSuccess("Đã lưu điểm vấn đáp.");
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const openReviewModal = (rec: InterviewQuestionRecord) => {
    setReviewRecord(rec);
    setIsCorrectDraft(rec.isCorrect ?? null);
    setExpectedDraft(rec.expectedAnswer ?? "");
    setFeedbackDraft(rec.lecturerFeedback ?? "");
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRecord || !submission) return;
    setIsSaving(true);
    try {
      await interviewAnswersService.reviewAnswer({
        submissionId: submission.id,
        questionNumber: reviewRecord.number,
        questionText: reviewRecord.question,
        isCorrect: isCorrectDraft,
        expectedAnswer: expectedDraft.trim(),
        lecturerFeedback: feedbackDraft.trim(),
      });

      const nextRecords = records.map((r) =>
        r.number === reviewRecord.number
          ? {
              ...r,
              isCorrect: isCorrectDraft,
              expectedAnswer: expectedDraft.trim() || null,
              lecturerFeedback: feedbackDraft.trim() || null,
            }
          : r
      );

      const resolved = resolveQuizDataFromSubmission(submission) ?? {
        answers: {},
        trueFalseAnswers: {},
        selectedQuestionNumbers: [],
        note: "",
        autoSubmitted: false,
        interviewCompleted: false,
        interviewRecords: [],
      };
      const updatedSub = await submissionsService.update(submission.id, {
        content: encodeQuizSubmissionContent({
          ...resolved,
          interviewRecords: nextRecords,
        }),
      });
      setSubmission(updatedSub);
      setRecords(nextRecords);
      setReviewRecord(null);
      toast.showSuccess("Đã lưu đánh giá câu vấn đáp.");
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || !assignment || !submission) {
    return (
      <LecturerShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
        </div>
      </LecturerShell>
    );
  }

  const studentName = submission.student?.fullName ?? "Học sinh";
  const studentCode = getStudentCodeText(submission.student);
  const resolved = resolveQuizDataFromSubmission(submission);
  const interviewCompleted = resolved?.interviewCompleted === true;
  const interviewScore = resolved?.interviewScore;
  const completedAt = resolved?.interviewCompletedAt;

  return (
    <LecturerShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div>
          <Link
            href={`/gv/lop/${classId}/bai-tap/${assignmentId}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách bài nộp
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
            Bài làm vấn đáp
          </h1>
          <p className="text-sm text-[#6B7280]">
            {studentName} • MSSV: {studentCode}
          </p>
        </div>

        {/* Summary Card */}
        <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#111827]">
                {studentName}
              </h2>
              <p className="text-xs text-[#6B7280]">
                Bài tập: {assignment.title}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                interviewCompleted
                  ? "bg-[#DCFCE7] text-[#15803D]"
                  : "bg-[#FEF3C7] text-[#B45309]"
              }`}
            >
              {interviewCompleted ? "Đã hoàn thành" : "Chưa hoàn thành"}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-base font-bold text-[#1B3B2E]">
              Điểm vấn đáp:{" "}
              {interviewScore != null
                ? `${interviewScore}/${assignment.maxScore}`
                : "Chưa chấm"}
            </p>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setScoreDraft(
                  interviewScore != null ? String(interviewScore) : ""
                );
                setScoreModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EDF6ED] px-4 py-2 text-xs font-bold text-[#1B3B2E] hover:bg-[#DBEDDB]"
            >
              <Edit3 className="h-4 w-4" />
              Chấm vấn đáp
            </button>
          </div>

          {completedAt && (
            <p className="mt-2 text-xs text-[#6B7280]">
              Hoàn thành lúc: {formatDateTimeVi(completedAt)}
            </p>
          )}
        </div>

        <AiEvaluationCard
          aiSummary={resolved?.interviewAiSummary}
          description="Đang phát triển — Đánh giá tự động của AI cho bài làm vấn đáp sẽ hiển thị tại đây."
        />

        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#111827]">
            Chi tiết bài làm vấn đáp ({records.length})
          </h2>
          {records.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
              {interviewCompleted
                ? "Học sinh đã hoàn thành lượt vấn đáp nhưng chưa có câu trả lời chi tiết nào được ghi lại."
                : "Học sinh chưa hoàn thành phần vấn đáp."}
            </div>
          ) : (
            records.map((rec) => (
              <div key={rec.number} className="space-y-1.5">
                <InterviewQuestionReviewCard
                  record={rec}
                  actorLabel="Câu trả lời của học sinh"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => openReviewModal(rec)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Đánh giá / Nhận xét câu này
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Edit Interview Score Modal */}
      <Modal
        open={scoreModalOpen}
        onClose={() => setScoreModalOpen(false)}
        title="Chấm điểm vấn đáp"
        footer={
          <>
            <button
              type="button"
              onClick={() => setScoreModalOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="interview-score-form"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu điểm
            </button>
          </>
        }
      >
        <form
          id="interview-score-form"
          onSubmit={(e) => void handleSaveScore(e)}
        >
          <label className="mb-1.5 block text-xs font-bold text-[#111827]">
            Điểm vấn đáp (tối đa {assignment.maxScore}) *
          </label>
          <input
            type="number"
            step="0.01"
            min={0}
            max={assignment.maxScore}
            value={scoreDraft}
            onChange={(e) => setScoreDraft(e.target.value)}
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </form>
      </Modal>

      {/* Review Single Interview Question Modal */}
      <Modal
        open={Boolean(reviewRecord)}
        onClose={() => setReviewRecord(null)}
        title={
          reviewRecord
            ? `Đánh giá câu vấn đáp ${reviewRecord.number}`
            : "Đánh giá"
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewRecord(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="review-interview-form"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu
            </button>
          </>
        }
      >
        {reviewRecord && (
          <form
            id="review-interview-form"
            onSubmit={(e) => void handleSaveReview(e)}
            className="space-y-4"
          >
            <p className="text-sm font-semibold text-[#111827]">
              {reviewRecord.question}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsCorrectDraft(true)}
                className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                  isCorrectDraft === true
                    ? "border-[#16A34A] bg-[#16A34A] text-white"
                    : "border-[#E2E8E4] bg-white text-[#111827]"
                }`}
              >
                Đúng
              </button>
              <button
                type="button"
                onClick={() => setIsCorrectDraft(false)}
                className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                  isCorrectDraft === false
                    ? "border-[#DC2626] bg-[#DC2626] text-white"
                    : "border-[#E2E8E4] bg-white text-[#111827]"
                }`}
              >
                Sai
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Đáp án / Gợi ý chuẩn (tuỳ chọn)
              </label>
              <textarea
                rows={2}
                value={expectedDraft}
                onChange={(e) => setExpectedDraft(e.target.value)}
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Nhận xét của giảng viên (tuỳ chọn)
              </label>
              <textarea
                rows={2}
                value={feedbackDraft}
                onChange={(e) => setFeedbackDraft(e.target.value)}
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
          </form>
        )}
      </Modal>
    </LecturerShell>
  );
}
