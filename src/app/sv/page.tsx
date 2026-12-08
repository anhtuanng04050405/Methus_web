"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Copy,
  Edit3,
  GraduationCap,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { Modal } from "@/components/ui/Modal";
import {
  type AssignmentModel,
  type ClassStudentModel,
  type SubmissionModel,
  getClassCodeLabel,
  getStudentCodeText,
} from "@/lib/models/domain";
import { resolveQuizDataFromSubmission } from "@/lib/models/exam";
import { classStudentsService } from "@/lib/services/class-students";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { profilesService } from "@/lib/services/profiles";
import { extractErrorMessage } from "@/lib/utils/format";

export default function StudentDashboardPage() {
  const { profile, refreshProfile } = useAuth();
  const toast = useToast();

  const [enrollments, setEnrollments] = useState<ClassStudentModel[]>([]);
  const [assignments, setAssignments] = useState<AssignmentModel[]>([]);
  const [subsByAssignment, setSubsByAssignment] = useState<
    Record<string, SubmissionModel>
  >({});
  const [isLoading, setIsLoading] = useState(true);

  const [editNameOpen, setEditNameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setIsLoading(true);
    try {
      const list = await classStudentsService.getClassesForStudent(profile.id);
      const classIds = Array.from(
        new Set(list.filter((e) => e.classInfo).map((e) => e.classInfo!.id))
      );

      let loadedAssignments: AssignmentModel[] = [];
      let subsMap: Record<string, SubmissionModel> = {};
      if (classIds.length > 0) {
        try {
          const [assignList, subList] = await Promise.all([
            assignmentsService.getByClasses(classIds),
            submissionsService.getByStudent(profile.id),
          ]);
          loadedAssignments = assignList;
          subsMap = Object.fromEntries(
            subList.map((s) => [s.assignmentId, s])
          );
        } catch {
          // Ignore partial load error
        }
      }

      setEnrollments(list);
      setAssignments(loadedAssignments);
      setSubsByAssignment(subsMap);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [profile, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const isAssignmentCompleted = (assignment: AssignmentModel): boolean => {
    const sub = subsByAssignment[assignment.id];
    if (!sub) return false;
    const quizData = resolveQuizDataFromSubmission(sub);
    if (quizData) return quizData.interviewCompleted;
    return true;
  };

  const handleCopyStudentCode = async () => {
    if (profile?.studentCode == null) return;
    try {
      await navigator.clipboard.writeText(String(profile.studentCode));
      toast.showSuccess(`Đã sao chép MSSV: ${profile.studentCode}`);
    } catch {
      toast.showInfo(`MSSV của bạn: ${profile.studentCode}`);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      toast.showError("Vui lòng nhập họ và tên");
      return;
    }
    setSavingName(true);
    try {
      await profilesService.update(profile.id, { fullName: trimmed });
      await refreshProfile();
      toast.showSuccess("Đã cập nhật họ và tên.");
      setEditNameOpen(false);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setSavingName(false);
    }
  };

  if (!profile) return null;

  const validEnrollments = enrollments.filter((e) => e.classInfo != null);
  const totalAssignments = assignments.length;
  const completedAssignments = assignments.filter(isAssignmentCompleted).length;
  const overallProgress =
    totalAssignments === 0 ? 0 : completedAssignments / totalAssignments;
  const overallPercent = Math.round(overallProgress * 100);

  return (
    <StudentShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
            Tổng quan Sinh viên
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Theo dõi MSSV, tiến độ hoàn thành bài tập và các lớp học bạn đang
            tham gia.
          </p>
        </div>

        {/* Top Grid: Profile + MSSV & Progress Ring */}
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          {/* Student Profile & MSSV Card */}
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
            <div className="flex items-center gap-3.5">
              <UserAvatar
                name={profile.fullName}
                avatarUrl={profile.avatarUrl}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-extrabold text-[#111827]">
                  {profile.fullName}
                </h2>
                <p className="truncate text-sm text-[#6B7280]">
                  {profile.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(profile.fullName);
                  setEditNameOpen(true);
                }}
                title="Sửa tên"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E4] px-3 py-2 text-xs font-semibold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Sửa tên
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#C9DEC2] bg-[#EDF6ED] px-4 py-3.5">
              <div className="flex items-center gap-3">
                <BadgeCheck className="h-6 w-6 shrink-0 text-[#1B3B2E]" />
                <div>
                  <p className="text-xs font-semibold text-[#50635D]">
                    Mã số sinh viên:
                  </p>
                  <p className="font-mono text-2xl font-extrabold tracking-[0.18em] text-[#1B3B2E]">
                    {getStudentCodeText(profile)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={profile.studentCode == null}
                onClick={() => void handleCopyStudentCode()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#1B3B2E] shadow-xs transition hover:bg-[#1B3B2E] hover:text-white disabled:opacity-50"
              >
                <Copy className="h-3.5 w-3.5" />
                Sao chép
              </button>
            </div>
          </div>

          {/* KPI + Progress Ring */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col justify-between rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF6ED] text-[#16A34A]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="mt-4">
                <p className="text-3xl font-extrabold tracking-tight text-[#111827]">
                  {overallPercent}%
                </p>
                <p className="mt-1 text-xs font-medium text-[#6B7280]">
                  {completedAssignments}/{totalAssignments} bài hoàn thành
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF6ED] text-[#16A34A]">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="mt-4">
                <p className="text-3xl font-extrabold tracking-tight text-[#111827]">
                  {validEnrollments.length} lớp
                </p>
                <p className="mt-1 text-xs font-medium text-[#6B7280]">
                  Lớp đang tham gia
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Tiến độ học tập */}
        <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#111827]">
              Tiến độ học tập
            </h2>
            <span className="text-sm font-bold text-[#16A34A]">
              {overallPercent}% ({completedAssignments}/{totalAssignments} bài)
            </span>
          </div>
          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E6ECE4]">
            <div
              className="h-full rounded-full bg-[#16A34A] transition-all"
              style={{ width: `${overallPercent}%` }}
            />
          </div>

          {validEnrollments.length === 0 ? (
            <p className="mt-3 text-sm text-[#6B7280]">
              Bạn chưa tham gia lớp học nào.
            </p>
          ) : totalAssignments === 0 ? (
            <p className="mt-3 text-sm text-[#6B7280]">
              Chưa có bài tập nào được giao trong các lớp của bạn.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {validEnrollments.map((enrollment) => {
                const cls = enrollment.classInfo!;
                const clsAssignments = assignments.filter(
                  (a) => a.classId === cls.id
                );
                const clsTotal = clsAssignments.length;
                const clsDone = clsAssignments.filter(
                  isAssignmentCompleted
                ).length;
                const clsPct =
                  clsTotal === 0 ? 100 : Math.round((clsDone / clsTotal) * 100);
                const courseName = cls.course?.name.trim() ?? "";
                const label = courseName
                  ? `${courseName} • ${cls.name}`
                  : cls.name;

                return (
                  <div key={cls.id}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium text-[#111827]">
                        {label}
                      </span>
                      <span className="shrink-0 text-xs font-bold text-[#374151]">
                        {clsPct}% ({clsDone}/{clsTotal})
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E6ECE4]">
                      <div
                        className="h-full rounded-full bg-[#16A34A]"
                        style={{ width: `${clsPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Lớp học của tôi */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#111827]">
              Lớp học của tôi ({validEnrollments.length})
            </h2>
            <Link
              href="/sv/lop"
              className="text-sm font-bold text-[#1B3B2E] hover:underline"
            >
              Xem tất cả
            </Link>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-[#1B3B2E]" />
            </div>
          ) : validEnrollments.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
              Bạn chưa được thêm vào lớp học nào.
              <br />
              Hãy cung cấp MSSV ở mục Tổng quan cho giảng viên.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {validEnrollments.map((enrollment, idx) => {
                const cls = enrollment.classInfo!;
                const courseName = cls.course?.name.trim() ?? "";
                const titleText = courseName || cls.name;
                return (
                  <Link
                    key={cls.id}
                    href={`/sv/lop/${cls.id}`}
                    className="group flex items-start gap-3.5 rounded-2xl border border-[#E2E8E4] bg-white p-4 transition hover:border-[#1B3B2E] hover:shadow-xs"
                  >
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16A34A]/15 text-sm font-extrabold text-[#16A34A]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[15px] font-bold text-[#111827] group-hover:text-[#1B3B2E]">
                        {titleText}
                      </h3>
                      <div className="mt-1.5 space-y-0.5 text-xs text-[#374151]">
                        <p>
                          <strong>Mã lớp:</strong> {getClassCodeLabel(cls)}
                        </p>
                        <p>
                          <strong>Tên lớp:</strong> {cls.name}
                        </p>
                        <p>
                          <strong>Học kì:</strong> {cls.semester}
                        </p>
                        {cls.room && cls.room.trim() && (
                          <p>
                            <strong>Phòng:</strong> {cls.room.trim()}
                          </p>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-[#9CA3AF] transition group-hover:translate-x-0.5 group-hover:text-[#1B3B2E]" />
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Edit Name Modal */}
      <Modal
        open={editNameOpen}
        onClose={() => setEditNameOpen(false)}
        title="Cập nhật họ và tên"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditNameOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="edit-name-form"
              disabled={savingName}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-4 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
            >
              {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu
            </button>
          </>
        }
      >
        <form id="edit-name-form" onSubmit={(e) => void handleSaveName(e)}>
          <label className="mb-1.5 block text-sm font-bold text-[#111827]">
            Họ và tên
          </label>
          <input
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </form>
      </Modal>
    </StudentShell>
  );
}
