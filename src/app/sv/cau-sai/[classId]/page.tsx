"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Lock, Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import {
  type AssignmentModel,
  type ClassModel,
  type SubmissionModel,
  getClassCodeLabel,
} from "@/lib/models/domain";
import {
  evaluateQuizSubmission,
  getWrongInterviewRecords,
  getWrongQuestionsFrom,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
  sortAssignmentsByCreatedAt,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage } from "@/lib/utils/format";

export default function StudentClassWrongAssignmentsPage() {
  const params = useParams<{ classId: string }>();
  const classId = params.classId;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [classModel, setClassModel] = useState<ClassModel | null>(null);
  const [assignments, setAssignments] = useState<AssignmentModel[]>([]);
  const [subsByAssignment, setSubsByAssignment] = useState<
    Record<string, SubmissionModel>
  >({});
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!profile || !classId) return;
    setIsLoading(true);
    try {
      const [cls, assignList, subList] = await Promise.all([
        classesService.getById(classId),
        assignmentsService.getByClass(classId),
        submissionsService.getByStudent(profile.id),
      ]);
      setClassModel(cls);
      setAssignments(sortAssignmentsByCreatedAt(assignList));
      setSubsByAssignment(
        Object.fromEntries(subList.map((s) => [s.assignmentId, s]))
      );
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [classId, profile, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const courseName = classModel?.course?.name.trim() ?? "";
  const titleText =
    courseName ||
    (classModel ? `Mã lớp ${getClassCodeLabel(classModel)}` : "Câu sai");

  return (
    <StudentShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div>
          <Link
            href="/sv/cau-sai"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách lớp
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
            {titleText}
          </h1>
          {classModel && (
            <p className="text-sm text-[#6B7280]">
              Mã lớp: {getClassCodeLabel(classModel)} • {classModel.name} • HK{" "}
              {classModel.semester}
            </p>
          )}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : assignments.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
            Lớp học chưa có bài tập / kíp thi nào.
          </div>
        ) : (
          <div className="space-y-3">
            {assignments.map((assignment, idx) => {
              const config = parseAssignmentExamConfig(assignment);
              const sub = subsByAssignment[assignment.id];
              const quizData = sub ? resolveQuizDataFromSubmission(sub) : null;
              const interviewCompleted = quizData?.interviewCompleted === true;
              const canViewWrong = Boolean(
                sub &&
                  interviewCompleted &&
                  quizData &&
                  config.questions.length > 0
              );

              const examQuestions = resolveQuestionsForSubmission(
                config,
                quizData
              );
              const wrongCount =
                canViewWrong && quizData
                  ? getWrongQuestionsFrom(quizData, examQuestions).length
                  : 0;
              const wrongInterviewCount = getWrongInterviewRecords(quizData).length;
              const totalQuestions = examQuestions.length;
              const evalResult =
                canViewWrong && quizData
                  ? evaluateQuizSubmission(
                      quizData,
                      examQuestions,
                      assignment.maxScore
                    )
                  : null;
              const effectiveScore = sub
                ? resolveSubmissionScore(sub, config, assignment.maxScore)
                : null;

              let statusText = "Chưa tham gia làm bài";
              let statusCls = "text-[#6B7280]";
              if (sub && !interviewCompleted) {
                statusText = "Chưa làm xong vấn đáp";
                statusCls = "text-[#B45309]";
              } else if (sub && config.questions.length === 0) {
                statusText = "Không có câu hỏi trắc nghiệm";
                statusCls = "text-[#6B7280]";
              } else if (canViewWrong && wrongCount === 0) {
                statusText = "Không có câu sai";
                statusCls = "text-[#15803D]";
              } else if (canViewWrong) {
                statusText = `Sai ${wrongCount}/${totalQuestions} câu`;
                statusCls = "text-[#B91C1C]";
              }

              const handleOpen = () => {
                if (!sub) {
                  toast.showInfo("Bạn chưa tham gia làm bài này.");
                  return;
                }
                if (!quizData || !interviewCompleted) {
                  toast.showInfo(
                    "Bạn chỉ có thể xem câu sai khi làm xong vấn đáp ở mục Lớp học."
                  );
                  return;
                }
                if (config.questions.length === 0) {
                  toast.showInfo("Bài này chưa có danh sách câu hỏi trắc nghiệm.");
                  return;
                }
                router.push(`/sv/cau-sai/${classId}/${assignment.id}`);
              };

              return (
                <button
                  key={assignment.id}
                  type="button"
                  onClick={handleOpen}
                  className="flex w-full items-start gap-3.5 rounded-2xl border border-[#E2E8E4] bg-white p-4 text-left transition hover:border-[#1B3B2E]"
                >
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                      canViewWrong && wrongCount > 0
                        ? "bg-[#FEE2E2] text-[#B91C1C]"
                        : "bg-[#16A34A]/15 text-[#16A34A]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs text-[#374151]">
                    <p className="text-base font-bold text-[#111827]">
                      {assignment.title}
                    </p>
                    <p>
                      <strong>Câu sai:</strong>{" "}
                      <span className={`font-bold ${statusCls}`}>
                        {statusText}
                      </span>
                    </p>
                    {sub && !interviewCompleted && (
                      <p className="text-[#B45309]">
                        <strong>Lưu ý:</strong> Bạn chỉ có thể xem khi làm xong
                        vấn đáp
                      </p>
                    )}
                    {canViewWrong && evalResult && quizData ? (
                      <>
                        <p>
                          <strong>Vấn đáp sai:</strong>{" "}
                          <span
                            className={`font-semibold ${
                              quizData.interviewRecords.length === 0
                                ? "text-[#B45309]"
                                : wrongInterviewCount === 0
                                  ? "text-[#15803D]"
                                  : "text-[#B91C1C]"
                            }`}
                          >
                            {quizData.interviewRecords.length === 0
                              ? "Đang phát triển"
                              : wrongInterviewCount === 0
                                ? "Không có câu sai"
                                : `Sai ${wrongInterviewCount}/${quizData.interviewRecords.length} câu`}
                          </span>
                        </p>
                        <p>
                          <strong>Số câu đúng:</strong> {evalResult.correctCount}
                          /{totalQuestions}
                        </p>
                        {effectiveScore != null && (
                          <p>
                            <strong>Điểm bài thi:</strong> {effectiveScore}/
                            {assignment.maxScore}
                          </p>
                        )}
                      </>
                    ) : (
                      <p>
                        <strong>Số câu hỏi:</strong> {totalQuestions}
                      </p>
                    )}
                  </div>
                  {canViewWrong ? (
                    <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-[#9CA3AF]" />
                  ) : (
                    <Lock className="mt-1 h-4 w-4 shrink-0 text-[#9CA3AF]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </StudentShell>
  );
}
