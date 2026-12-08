"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Brain,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Loader2,
  Play,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import { Modal } from "@/components/ui/Modal";
import {
  type AssignmentModel,
  type ClassModel,
  type SubmissionModel,
  getClassCodeLabel,
  getStudentCodeText,
} from "@/lib/models/domain";
import {
  type AssignmentExamConfig,
  getEffectiveDurationMinutes,
  getEffectiveEssayCount,
  getEffectiveQuestionCount,
  getExamWindowStatusAt,
  getTotalExamQuestionCount,
  parseAssignmentExamConfig,
  resolveQuizDataFromSubmission,
  resolveSubmissionScoreBreakdown,
  sortAssignmentsByCreatedAt,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { loadExamDraft } from "@/lib/services/exam-draft";
import { extractErrorMessage, formatDateTimeVi } from "@/lib/utils/format";

export default function StudentClassDetailPage() {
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
  const [confirmTarget, setConfirmTarget] = useState<{
    assignment: AssignmentModel;
    config: AssignmentExamConfig;
  } | null>(null);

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

  const handleStartExamClick = (
    assignment: AssignmentModel,
    config: AssignmentExamConfig
  ) => {
    const existing = subsByAssignment[assignment.id];
    if (existing) {
      const quiz = resolveQuizDataFromSubmission(existing);
      if (quiz?.interviewCompleted) {
        router.push(`/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`);
      } else {
        router.push(`/sv/lop/${classId}/bai-tap/${assignment.id}/van-dap`);
      }
      return;
    }

    const windowStatus = getExamWindowStatusAt(config, new Date());
    if (windowStatus !== "open") {
      const reason =
        windowStatus === "notScheduled"
          ? "Giảng viên chưa mở thời gian kíp thi cho bài này."
          : windowStatus === "upcoming"
            ? `Chưa đến thời gian mở kíp thi (mở lúc ${formatDateTimeVi(config.openAt)}).`
            : `Kíp thi đã đóng lúc ${formatDateTimeVi(config.closeAt)}. Bạn không thể làm bài.`;
      toast.showError(reason);
      return;
    }

    if (config.questions.length === 0 && config.essayQuestions.length === 0) {
      toast.showError("Giảng viên chưa tải đề câu hỏi cho kíp thi này.");
      return;
    }

    const activeDraft = profile ? loadExamDraft(assignment.id, profile.id) : null;
    if (activeDraft) {
      if (activeDraft.step === "essay") {
        router.push(`/sv/lop/${classId}/bai-tap/${assignment.id}/tu-luan`);
        return;
      }
      if (activeDraft.step === "viva") {
        router.push(`/sv/lop/${classId}/bai-tap/${assignment.id}/van-dap`);
        return;
      }
      router.push(`/sv/lop/${classId}/bai-tap/${assignment.id}/lam-bai`);
      return;
    }

    setConfirmTarget({ assignment, config });
  };

  if (!profile) return null;

  return (
    <StudentShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div>
          <Link
            href="/sv/lop"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách lớp
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827]">
            {classModel
              ? `Mã lớp ${getClassCodeLabel(classModel)} — ${classModel.name}`
              : "Chi tiết lớp học"}
          </h1>
          {classModel && (
            <p className="mt-0.5 text-sm text-[#6B7280]">
              HK {classModel.semester}
              {classModel.course ? ` • ${classModel.course.name}` : ""}
              {classModel.room ? ` • Phòng ${classModel.room}` : ""}
            </p>
          )}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : assignments.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
            Lớp học chưa có kíp thi / bài tập nào.
          </div>
        ) : (
          <div className="space-y-3.5">
            {assignments.map((assignment, index) => {
              const config = parseAssignmentExamConfig(assignment);
              const sub = subsByAssignment[assignment.id];
              const activeDraft =
                !sub && profile ? loadExamDraft(assignment.id, profile.id) : null;
              const quizData = sub ? resolveQuizDataFromSubmission(sub) : null;
              const interviewCompleted = quizData?.interviewCompleted === true;
              const windowStatus = getExamWindowStatusAt(config, new Date());
              const totalQCount = getTotalExamQuestionCount(config);
              const canStart =
                !sub && windowStatus === "open" && totalQCount > 0;
              const breakdown =
                sub && interviewCompleted
                  ? resolveSubmissionScoreBreakdown(
                    sub,
                    config,
                    assignment.maxScore
                  )
                  : null;
              const fmtPts = (v: number) => Number(v.toFixed(2)).toString();

              let statusBadgeText = "Chưa làm bài";
              let statusBadgeCls =
                "border-[#E2E8E4] bg-[#F3F4F6] text-[#4B5563]";
              let statusIcon: "done" | "pending" | "none" = "none";

              if (activeDraft) {
                statusBadgeText =
                  activeDraft.step === "essay"
                    ? "Đang làm dở · Tự luận"
                    : activeDraft.step === "viva"
                      ? "Đang làm dở · Vấn đáp AI"
                      : "Đang làm dở · Phần I & II";
                statusBadgeCls =
                  "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]";
                statusIcon = "pending";
              } else if (sub && !interviewCompleted) {
                statusBadgeText = "Chưa xong Vấn đáp AI";
                statusBadgeCls =
                  "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]";
                statusIcon = "pending";
              } else if (breakdown) {
                statusBadgeText = breakdown.isFinalized
                  ? "Đã chấm"
                  : "AI chấm, chờ Giảng viên chốt";
                statusBadgeCls = breakdown.isFinalized
                  ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#15803D]"
                  : "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]";
                statusIcon = breakdown.isFinalized ? "done" : "pending";
              }

              const scheduleText =
                config.openAt || config.closeAt
                  ? `${config.openAt ? formatDateTimeVi(config.openAt) : "..."} – ${config.closeAt ? formatDateTimeVi(config.closeAt) : "..."}`
                  : "Chưa đặt lịch";

              const structureText =
                getEffectiveEssayCount(config) > 0
                  ? `${totalQCount} câu (${getEffectiveQuestionCount(config)} TN/ĐS + ${getEffectiveEssayCount(config)} Tự luận)`
                  : `${totalQCount} câu Trắc nghiệm & Đúng/Sai`;

              return (
                <article
                  key={assignment.id}
                  className="overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.03)] transition hover:border-[#C8DEC1]"
                >
                  <div className="p-5">
                    {/* Header: Index + Title + Meta + Status Pill */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDF6ED] text-sm font-extrabold text-[#1B3B2E]">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-base font-extrabold tracking-tight text-[#111827]">
                            {assignment.title}
                          </h2>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B7280]">
                            <span className="inline-flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5 text-[#50635D]" />
                              {structureText}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <CalendarClock className="h-3.5 w-3.5 text-[#50635D]" />
                              {scheduleText}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${statusBadgeCls}`}
                      >
                        {statusIcon === "done" && (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {statusIcon === "pending" && (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {statusBadgeText}
                      </span>
                    </div>

                    {/* Score Breakdown Grid (4 Full-Width Tiles: TN | Vấn đáp | Tự luận | Tổng điểm) */}
                    {breakdown && (
                      <div className="mt-4 space-y-3">
                        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                          {/* 1. Điểm trắc nghiệm */}
                          <div className="rounded-xl border border-[#E5EAE7] bg-[#FAFBF9] p-3">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-bold text-[#50635D]">
                                Điểm trắc nghiệm
                              </span>
                              <span className="rounded-md bg-[#EDF6ED] px-1.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                                Đã chấm
                              </span>
                            </div>
                            <p className="mt-1.5 text-lg font-extrabold tracking-tight text-[#15803D]">
                              {fmtPts(breakdown.objectiveScore)}
                              <span className="text-xs font-semibold text-[#6B7280]">
                                /{fmtPts(breakdown.objectiveMaxScore)}đ
                              </span>
                            </p>
                          </div>

                          {/* 2. Điểm vấn đáp */}
                          <div
                            className={`rounded-xl border p-3 ${
                              breakdown.vivaStatus === "Đã chấm"
                                ? "border-[#E5EAE7] bg-[#FAFBF9]"
                                : "border-[#DBEAFE] bg-[#F5F9FF]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-bold text-[#50635D]">
                                Điểm vấn đáp
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                  breakdown.vivaStatus === "Đã chấm"
                                    ? "bg-[#EDF6ED] text-[#15803D]"
                                    : "bg-[#FEF3C7] text-[#92400E]"
                                }`}
                              >
                                {breakdown.vivaStatus === "Đã chấm"
                                  ? "Đã chấm"
                                  : "AI chấm · Chờ GV"}
                              </span>
                            </div>
                            <p
                              className={`mt-1.5 text-lg font-extrabold tracking-tight ${
                                breakdown.vivaStatus === "Đã chấm"
                                  ? "text-[#15803D]"
                                  : "text-[#1D4ED8]"
                              }`}
                            >
                              {breakdown.vivaMaxScore <= 0 ? (
                                <span className="text-xs font-semibold text-[#9CA3AF]">
                                  Không tính điểm
                                </span>
                              ) : breakdown.vivaScore != null ? (
                                <>
                                  {fmtPts(breakdown.vivaScore)}
                                  <span className="text-xs font-semibold text-[#6B7280]">
                                    /{fmtPts(breakdown.vivaMaxScore)}đ
                                  </span>
                                </>
                              ) : (
                                <span className="text-sm font-bold text-[#1D4ED8]">
                                  Chờ chấm{" "}
                                  <span className="text-xs font-semibold text-[#6B7280]">
                                    (/{fmtPts(breakdown.vivaMaxScore)}đ)
                                  </span>
                                </span>
                              )}
                            </p>
                          </div>

                          {/* 3. Điểm tự luận */}
                          <div
                            className={`rounded-xl border p-3 ${
                              breakdown.essayMaxScore <= 0
                                ? "border-[#E5EAE7] bg-[#F9FAF9]"
                                : breakdown.essayStatus === "Đã chấm"
                                  ? "border-[#E5EAE7] bg-[#FAFBF9]"
                                  : "border-[#FDE68A] bg-[#FFFDF5]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-bold text-[#50635D]">
                                Điểm tự luận
                              </span>
                              {breakdown.essayMaxScore > 0 ? (
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    breakdown.essayStatus === "Đã chấm"
                                      ? "bg-[#EDF6ED] text-[#15803D]"
                                      : "bg-[#FEF3C7] text-[#92400E]"
                                  }`}
                                >
                                  {breakdown.essayStatus === "Đã chấm"
                                    ? "Đã chấm"
                                    : "AI chấm · Chờ GV"}
                                </span>
                              ) : (
                                <span className="rounded-md bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7280]">
                                  Không có
                                </span>
                              )}
                            </div>
                            <p
                              className={`mt-1.5 text-lg font-extrabold tracking-tight ${
                                breakdown.essayStatus === "Đã chấm"
                                  ? "text-[#15803D]"
                                  : "text-[#B45309]"
                              }`}
                            >
                              {breakdown.essayMaxScore <= 0 ? (
                                <span className="text-xs font-semibold text-[#9CA3AF]">
                                  0đ
                                </span>
                              ) : breakdown.essayScore != null ? (
                                <>
                                  {fmtPts(breakdown.essayScore)}
                                  <span className="text-xs font-semibold text-[#6B7280]">
                                    /{fmtPts(breakdown.essayMaxScore)}đ
                                  </span>
                                </>
                              ) : (
                                <span className="text-sm font-bold text-[#B45309]">
                                  Chờ chấm{" "}
                                  <span className="text-xs font-semibold text-[#6B7280]">
                                    (/{fmtPts(breakdown.essayMaxScore)}đ)
                                  </span>
                                </span>
                              )}
                            </p>
                          </div>

                          {/* 4. Tổng điểm */}
                          <div className="rounded-xl border border-[#B7D8BA] bg-[#EDF6ED] p-3">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-extrabold text-[#1B3B2E]">
                                Tổng điểm
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                  breakdown.totalStatus === "Đã chấm"
                                    ? "bg-white/90 text-[#15803D]"
                                    : "bg-[#FEF3C7] text-[#92400E]"
                                }`}
                              >
                                {breakdown.totalStatus === "Đã chấm"
                                  ? "Đã chấm"
                                  : "Chờ GV chốt"}
                              </span>
                            </div>
                            <p className="mt-1.5 text-lg font-extrabold tracking-tight text-[#1B3B2E]">
                              {breakdown.totalScore != null ? (
                                <>
                                  {fmtPts(breakdown.totalScore)}
                                  <span className="text-xs font-semibold text-[#50635D]">
                                    /{fmtPts(breakdown.totalMaxScore)}đ
                                  </span>
                                </>
                              ) : (
                                <span className="text-sm font-bold text-[#1B3B2E]">
                                  Chờ chốt{" "}
                                  <span className="text-xs font-semibold text-[#50635D]">
                                    (/{fmtPts(breakdown.totalMaxScore)}đ)
                                  </span>
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {sub && !interviewCompleted && (
                      <div className="mt-3.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-semibold text-[#92400E]">
                        Bạn chỉ có thể xem điểm chi tiết sau khi hoàn thành bước
                        Vấn đáp AI.
                      </div>
                    )}
                  </div>

                  {/* Footer Action Bar (Full Width, Clean Alignment) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1EE] bg-[#FAFBF9] px-5 py-3">
                    <p className="text-xs text-[#6B7280]">
                      {sub
                        ? `Đã nộp bài lúc ${formatDateTimeVi(sub.submittedAt)}`
                        : activeDraft
                          ? "Bài làm đang được lưu nháp — Bạn có thể tiếp tục ngay."
                          : canStart
                            ? "Kíp thi đang mở — Bấm Làm bài để bắt đầu."
                            : windowStatus === "upcoming"
                              ? "Chưa đến giờ mở kíp thi."
                              : windowStatus === "closed"
                                ? "Kíp thi đã đóng."
                                : "Chưa sẵn sàng mở kíp thi."}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      {!sub ? (
                        <button
                          type="button"
                          disabled={!canStart}
                          onClick={() =>
                            handleStartExamClick(assignment, config)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#142D23] disabled:bg-[#D1D5DB] disabled:text-[#6B7280] sm:text-sm"
                        >
                          <Play className="h-4 w-4" />
                          {activeDraft
                            ? activeDraft.step === "essay"
                              ? "Tiếp tục Tự luận"
                              : activeDraft.step === "viva"
                                ? "Tiếp tục Vấn đáp AI"
                                : "Tiếp tục làm bài"
                            : "Làm bài"}
                        </button>
                      ) : !interviewCompleted ? (
                        <Link
                          href={`/sv/lop/${classId}/bai-tap/${assignment.id}/van-dap`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#142D23] sm:text-sm"
                        >
                          <Brain className="h-4 w-4" />
                          Làm vấn đáp
                        </Link>
                      ) : (
                        <Link
                          href={`/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#142D23] sm:text-sm"
                        >
                          <Eye className="h-4 w-4" />
                          Xem điểm và bài làm
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Dialog before starting exam */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="Xác nhận vào làm bài thi"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmTarget(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirmTarget) return;
                const aid = confirmTarget.assignment.id;
                try {
                  if (
                    document.documentElement.requestFullscreen &&
                    !document.fullscreenElement
                  ) {
                    await document.documentElement.requestFullscreen();
                  }
                } catch {
                  // Trình duyệt từ chối hoặc không hỗ trợ -> trang làm bài sẽ yêu cầu bật lại
                }
                setConfirmTarget(null);
                router.push(`/sv/lop/${classId}/bai-tap/${aid}/lam-bai`);
              }}
              className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23]"
            >
              Xác nhận & Bật toàn màn hình
            </button>
          </>
        }
      >
        {confirmTarget && (
          <div className="space-y-4 text-sm">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[#1B3B2E] uppercase">
                Thông tin thí sinh
              </p>
              <div className="space-y-1 text-[#111827]">
                <p>
                  <strong>Họ và tên:</strong> {profile.fullName}
                </p>
                <p>
                  <strong>MSSV:</strong> {getStudentCodeText(profile)}
                </p>
                <p>
                  <strong>Email:</strong> {profile.email}
                </p>
              </div>
            </div>

            <div className="border-t border-[#E2E8E4] pt-3">
              <p className="mb-1.5 text-xs font-bold text-[#1B3B2E] uppercase">
                Thông tin kíp thi
              </p>
              <div className="space-y-1 text-[#111827]">
                <p>
                  <strong>Lớp học:</strong> {classModel?.name}
                </p>
                <p>
                  <strong>Kíp thi:</strong> {confirmTarget.assignment.title}
                </p>
                <p>
                  <strong>Số câu hỏi:</strong>{" "}
                  {getEffectiveQuestionCount(confirmTarget.config)} câu
                </p>
                <p>
                  <strong>Thời gian làm bài:</strong>{" "}
                  {getEffectiveDurationMinutes(confirmTarget.config)} phút
                </p>
                <p>
                  <strong>Khung giờ:</strong>{" "}
                  {confirmTarget.config.openAt && confirmTarget.config.closeAt
                    ? `${formatDateTimeVi(confirmTarget.config.openAt)} – ${formatDateTimeVi(confirmTarget.config.closeAt)}`
                    : "Đang mở"}
                </p>
                <p>
                  <strong>Điểm tối đa:</strong>{" "}
                  {confirmTarget.assignment.maxScore}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs leading-relaxed text-[#92400E]">
              Lưu ý: Bài thi yêu cầu bật chế độ toàn màn hình. Mỗi thí sinh chỉ
              được làm 1 lần. Nếu bạn thoát toàn màn hình, chuyển tab hoặc rời
              khỏi màn hình, hệ thống sẽ tự động nộp bài. Sau khi nộp bài, bạn
              bắt buộc phải hoàn thành phần vấn đáp trước khi rời khỏi màn hình.
            </div>
          </div>
        )}
      </Modal>
    </StudentShell>
  );
}
