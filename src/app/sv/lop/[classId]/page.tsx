"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Brain,
  Eye,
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
  getEffectiveQuestionCount,
  getExamWindowStatusAt,
  parseAssignmentExamConfig,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
  sortAssignmentsByCreatedAt,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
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

    if (config.questions.length === 0) {
      toast.showError("Giảng viên chưa tải đề câu hỏi cho kíp thi này.");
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
              const quizData = sub ? resolveQuizDataFromSubmission(sub) : null;
              const interviewCompleted = quizData?.interviewCompleted === true;
              const windowStatus = getExamWindowStatusAt(config, new Date());
              const canStart =
                !sub && windowStatus === "open" && config.questions.length > 0;
              const effectiveScore = sub
                ? resolveSubmissionScore(sub, config, assignment.maxScore)
                : null;

              let statusText = "Chưa tham gia làm bài";
              let statusCls = "text-[#6B7280]";
              if (sub && !interviewCompleted) {
                statusText = "Chưa làm xong vấn đáp";
                statusCls = "text-[#B45309]";
              } else if (sub && interviewCompleted) {
                statusText = "Đã hoàn thành";
                statusCls = "text-[#15803D]";
              }

              let yourScoreText = "Chưa có";
              let yourScoreCls = "text-[#6B7280]";
              if (sub && !interviewCompleted) {
                yourScoreText = "Bạn chỉ có thể xem khi làm xong vấn đáp";
                yourScoreCls = "text-[#B45309] font-medium";
              } else if (sub && interviewCompleted) {
                yourScoreText =
                  effectiveScore != null
                    ? `${effectiveScore}/${assignment.maxScore}`
                    : "Chờ chấm";
                yourScoreCls = "text-[#15803D] font-bold";
              }

              let interviewScoreText = "Bạn chưa làm vấn đáp";
              let interviewScoreCls = "text-[#6B7280]";
              if (sub && interviewCompleted) {
                if (quizData?.interviewScore != null) {
                  interviewScoreText = `${quizData.interviewScore}/${assignment.maxScore}`;
                  interviewScoreCls = "text-[#15803D] font-semibold";
                } else {
                  interviewScoreText = "Chờ AI chấm";
                  interviewScoreCls = "text-[#1B3B2E] font-semibold";
                }
              }

              const scheduleText =
                config.openAt && config.closeAt
                  ? `${formatDateTimeVi(config.openAt)} - ${formatDateTimeVi(config.closeAt)}`
                  : assignment.dueDate
                    ? formatDateTimeVi(assignment.dueDate)
                    : "Chưa đặt lịch";

              return (
                <div
                  key={assignment.id}
                  className="rounded-2xl border border-[#E2E8E4] bg-white p-5"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDF6ED] text-sm font-extrabold text-[#1B3B2E]">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1 text-sm">
                      <h2 className="text-base font-bold text-[#111827]">
                        {assignment.title}
                      </h2>
                      <p>
                        <strong>Trạng thái bài làm:</strong>{" "}
                        <span className={`font-semibold ${statusCls}`}>
                          {statusText}
                        </span>
                      </p>
                      <p>
                        <strong>Điểm của bạn:</strong>{" "}
                        <span className={yourScoreCls}>{yourScoreText}</span>
                      </p>
                      <p>
                        <strong>Điểm vấn đáp:</strong>{" "}
                        <span className={interviewScoreCls}>
                          {interviewScoreText}
                        </span>
                      </p>
                      <p className="text-[#374151]">
                        <strong>Số câu hỏi:</strong> {config.questions.length}
                      </p>
                      <p className="text-[#374151]">
                        <strong>Kíp thi:</strong> {scheduleText}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 sm:self-end">
                      {!sub ? (
                        <button
                          type="button"
                          disabled={!canStart}
                          onClick={() =>
                            handleStartExamClick(assignment, config)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#142D23] disabled:bg-[#D1D5DB] disabled:text-[#6B7280]"
                        >
                          <Play className="h-4 w-4" />
                          Làm bài
                        </button>
                      ) : !interviewCompleted ? (
                        <Link
                          href={`/sv/lop/${classId}/bai-tap/${assignment.id}/van-dap`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#142D23]"
                        >
                          <Brain className="h-4 w-4" />
                          Làm vấn đáp
                        </Link>
                      ) : (
                        <>
                          <Link
                            href={`/sv/lop/${classId}/bai-tap/${assignment.id}/xem-van-dap`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E4] bg-white px-3.5 py-2 text-sm font-semibold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                          >
                            <Brain className="h-4 w-4" />
                            Xem lại vấn đáp
                          </Link>
                          <Link
                            href={`/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E4] bg-white px-3.5 py-2 text-sm font-semibold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                          >
                            <Eye className="h-4 w-4" />
                            Xem bài làm
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                </div>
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
