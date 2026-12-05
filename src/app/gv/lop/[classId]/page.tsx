"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  ClipboardList,
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import { Modal } from "@/components/ui/Modal";
import { UserAvatar } from "@/components/ui/UserAvatar";
import {
  type AssignmentModel,
  type ClassModel,
  type ClassStudentModel,
  type SubmissionModel,
  type UserProfile,
  getClassCodeLabel,
  getStudentCodeText,
} from "@/lib/models/domain";
import {
  encodeExamDescription,
  parseAssignmentExamConfig,
  resolveSubmissionScore,
  sortAssignmentsByCreatedAt,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { classStudentsService } from "@/lib/services/class-students";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { profilesService } from "@/lib/services/profiles";
import { parseStudentCodesFromXlsx } from "@/lib/parsers/xlsx-parser";
import {
  extractErrorMessage,
  formatDateTimeVi,
  toDateInputValue,
} from "@/lib/utils/format";

export default function LecturerClassDetailPage() {
  const params = useParams<{ classId: string }>();
  const classId = params.classId;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<"students" | "assignments" | "analytics">("students");
  const [classModel, setClassModel] = useState<ClassModel | null>(null);
  const [allEnrollments, setAllEnrollments] = useState<ClassStudentModel[]>([]);
  const [assignments, setAssignments] = useState<AssignmentModel[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<SubmissionModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Excel import state
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [importSummary, setImportSummary] = useState<{
    fileName: string;
    totalCount: number;
    addedCount: number;
    alreadyCount: number;
    failedEntries: Array<{ code: string; reason: string }>;
  } | null>(null);

  // Quick MSSV input
  const [quickMssv, setQuickMssv] = useState("");
  const [addingMssv, setAddingMssv] = useState(false);

  // Student picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerStudents, setPickerStudents] = useState<UserProfile[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [addingStudentId, setAddingStudentId] = useState<string | null>(null);

  // Assignment form modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingAssign, setEditingAssign] = useState<AssignmentModel | null>(
    null
  );
  const [assignTitle, setAssignTitle] = useState("");
  const [assignDesc, setAssignDesc] = useState("");
  const [assignMaxScore, setAssignMaxScore] = useState("10");
  const [assignDueDate, setAssignDueDate] = useState("");
  const [savingAssign, setSavingAssign] = useState(false);

  const loadData = useCallback(async () => {
    if (!classId) return;
    setIsLoading(true);
    try {
      const [cls, enrollments, assignList] = await Promise.all([
        classesService.getById(classId),
        classStudentsService.getStudentsInClass(classId, null),
        assignmentsService.getByClass(classId),
      ]);
      let subs: SubmissionModel[] = [];
      if (assignList.length > 0) {
        try {
          subs = await submissionsService.getByAssignments(
            assignList.map((a) => a.id)
          );
        } catch {
          // Ignore
        }
      }
      setClassModel(cls);
      setAllEnrollments(enrollments);
      setAssignments(sortAssignmentsByCreatedAt(assignList));
      setAllSubmissions(subs);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [classId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeStudents = allEnrollments.filter((e) => e.status === "active");
  const inactiveStudents = allEnrollments.filter((e) => e.status !== "active");
  const activeStudentIds = new Set(activeStudents.map((e) => e.studentId));

  // Quick add by MSSV
  const handleQuickAddMssv = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = quickMssv.trim();
    if (!code) return;
    setAddingMssv(true);
    try {
      const res = await classStudentsService.addStudentByCode({
        classId,
        studentCode: code,
      });
      if (res.success) {
        toast.showSuccess(
          res.alreadyEnrolled
            ? `Sinh viên ${res.student?.fullName ?? code} đã có trong lớp.`
            : `Đã thêm sinh viên ${res.student?.fullName ?? code} vào lớp.`
        );
        setQuickMssv("");
        await loadData();
      } else {
        toast.showError(res.errorMessage ?? "Không thể thêm sinh viên.");
      }
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setAddingMssv(false);
    }
  };

  // Excel import
  const handleExcelFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isImportingExcel) return;

    let codes: string[];
    try {
      const buf = await file.arrayBuffer();
      codes = await parseStudentCodesFromXlsx(buf);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
      return;
    }

    if (codes.length === 0) {
      toast.showError(
        `Không tìm thấy mã số sinh viên hợp lệ nào trong file "${file.name}".`
      );
      return;
    }

    setIsImportingExcel(true);
    setImportProgress({ done: 0, total: codes.length });
    let addedCount = 0;
    let reactivatedCount = 0;
    let alreadyCount = 0;
    const failedEntries: Array<{ code: string; reason: string }> = [];

    try {
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        try {
          const res = await classStudentsService.addStudentByCode({
            classId,
            studentCode: code,
          });
          if (res.success) {
            if (res.alreadyEnrolled) alreadyCount++;
            else if (res.reactivated) reactivatedCount++;
            else addedCount++;
          } else {
            failedEntries.push({
              code,
              reason: res.errorMessage ?? "Không tìm thấy sinh viên.",
            });
          }
        } catch (err) {
          failedEntries.push({ code, reason: extractErrorMessage(err) });
        }
        setImportProgress({ done: i + 1, total: codes.length });
      }

      await loadData();
      const totalSuccess = addedCount + reactivatedCount;
      if (failedEntries.length === 0) {
        const parts: string[] = [];
        if (totalSuccess > 0) parts.push(`đã thêm ${totalSuccess} sinh viên`);
        if (alreadyCount > 0)
          parts.push(`${alreadyCount} sinh viên đã có trong lớp`);
        toast.showSuccess(
          parts.length > 0
            ? `Nhập "${file.name}" thành công: ${parts.join(", ")}.`
            : `Đã xử lý ${codes.length} MSSV từ "${file.name}".`
        );
      } else {
        setImportSummary({
          fileName: file.name,
          totalCount: codes.length,
          addedCount: totalSuccess,
          alreadyCount,
          failedEntries,
        });
      }
    } finally {
      setIsImportingExcel(false);
    }
  };

  // Picker search
  const searchPicker = useCallback(
    async (query: string) => {
      setPickerLoading(true);
      try {
        const list = await profilesService.searchStudents(query);
        setPickerStudents(list);
      } catch (error) {
        toast.showError(extractErrorMessage(error));
      } finally {
        setPickerLoading(false);
      }
    },
    [toast]
  );

  const openStudentPicker = () => {
    setPickerQuery("");
    setPickerOpen(true);
    void searchPicker("");
  };

  const handleEnrollFromPicker = async (student: UserProfile) => {
    if (!profile) return;
    setAddingStudentId(student.id);
    try {
      await classStudentsService.enrollStudent({
        classId,
        studentId: student.id,
        addedBy: profile.id,
      });
      toast.showSuccess(`Đã thêm ${student.fullName} vào lớp.`);
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setAddingStudentId(null);
    }
  };

  const handleRemoveStudent = async (item: ClassStudentModel) => {
    try {
      await classStudentsService.updateStatus(item.id, "removed");
      toast.showSuccess("Đã xoá sinh viên khỏi lớp.");
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  const handleRestoreStudent = async (item: ClassStudentModel) => {
    try {
      await classStudentsService.updateStatus(item.id, "active");
      toast.showSuccess("Đã khôi phục sinh viên vào lớp.");
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  // Assignment CRUD
  const openAssignmentModal = (existing?: AssignmentModel) => {
    setEditingAssign(existing ?? null);
    if (existing) {
      const cfg = parseAssignmentExamConfig(existing);
      setAssignTitle(existing.title);
      setAssignDesc(cfg.note);
      setAssignMaxScore(String(existing.maxScore));
      setAssignDueDate(toDateInputValue(existing.dueDate));
    } else {
      setAssignTitle("");
      setAssignDesc("");
      setAssignMaxScore("10");
      setAssignDueDate("");
    }
    setAssignModalOpen(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMax = Number.parseFloat(assignMaxScore);
    if (!assignTitle.trim() || Number.isNaN(parsedMax) || parsedMax <= 0) {
      toast.showError("Vui lòng nhập tiêu đề và điểm tối đa hợp lệ (> 0).");
      return;
    }

    const dueDateObj = assignDueDate
      ? new Date(`${assignDueDate}T23:59:00`)
      : null;

    setSavingAssign(true);
    try {
      if (!editingAssign) {
        const created = await assignmentsService.create({
          classId,
          title: assignTitle.trim(),
          description: assignDesc.trim(),
          dueDate: dueDateObj,
          maxScore: parsedMax,
        });
        toast.showSuccess("Đã tạo bài tập mới.");
        setAssignModalOpen(false);
        router.push(`/gv/lop/${classId}/bai-tap/${created.id}`);
      } else {
        const prevConfig = parseAssignmentExamConfig(editingAssign);
        const mergedDesc = encodeExamDescription({
          ...prevConfig,
          note: assignDesc.trim(),
          closeAt: dueDateObj,
        });
        await assignmentsService.update(editingAssign.id, {
          title: assignTitle.trim(),
          description: mergedDesc,
          dueDate: dueDateObj,
          clearDueDate: dueDateObj == null,
          maxScore: parsedMax,
        });
        toast.showSuccess("Đã cập nhật bài tập.");
        setAssignModalOpen(false);
        await loadData();
      }
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setSavingAssign(false);
    }
  };

  const handleDeleteAssignment = async (a: AssignmentModel) => {
    if (!window.confirm(`Bạn có chắc muốn xoá bài tập "${a.title}"?`)) return;
    try {
      await assignmentsService.delete(a.id);
      toast.showSuccess("Đã xoá bài tập.");
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  // Analytics calculations
  const assignmentMap = new Map(assignments.map((a) => [a.id, a]));
  const effectiveScores: number[] = [];
  for (const sub of allSubmissions) {
    const a = assignmentMap.get(sub.assignmentId);
    if (a) {
      const cfg = parseAssignmentExamConfig(a);
      const resolved = resolveSubmissionScore(sub, cfg, a.maxScore);
      if (resolved != null) effectiveScores.push(resolved);
    } else if (sub.score != null) {
      effectiveScores.push(sub.score);
    }
  }
  const avgScore =
    effectiveScores.length === 0
      ? null
      : effectiveScores.reduce((acc, v) => acc + v, 0) / effectiveScores.length;
  const expectedSubs = activeStudents.length * assignments.length;
  const completionRate =
    expectedSubs === 0
      ? 0
      : Math.min(1, allSubmissions.length / expectedSubs);

  return (
    <LecturerShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link
              href="/gv/lop"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại danh sách lớp
            </Link>
            <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
              {classModel
                ? `Mã lớp ${getClassCodeLabel(classModel)} — ${classModel.name}`
                : "Chi tiết lớp học"}
            </h1>
            {classModel && (
              <p className="text-sm text-[#6B7280]">
                HK {classModel.semester}
                {classModel.course ? ` • ${classModel.course.name}` : ""}
                {classModel.room ? ` • Phòng ${classModel.room}` : ""}
              </p>
            )}
          </div>

          {activeTab === "assignments" && (
            <button
              type="button"
              onClick={() => openAssignmentModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#142D23]"
            >
              <Plus className="h-4 w-4" />
              Tạo bài tập
            </button>
          )}
        </div>

        {/* Sub-Tabs */}
        <div className="flex gap-1 border-b border-[#E2E8E4]">
          <TabButton
            active={activeTab === "students"}
            onClick={() => setActiveTab("students")}
            icon={<Users className="h-4 w-4" />}
            label={`Sinh viên (${activeStudents.length})`}
          />
          <TabButton
            active={activeTab === "assignments"}
            onClick={() => setActiveTab("assignments")}
            icon={<ClipboardList className="h-4 w-4" />}
            label={`Bài tập (${assignments.length})`}
          />
          <TabButton
            active={activeTab === "analytics"}
            onClick={() => setActiveTab("analytics")}
            icon={<BarChart3 className="h-4 w-4" />}
            label="Năng lực lớp"
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : activeTab === "students" ? (
          <div className="space-y-5">
            {/* Add Students Card */}
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#111827]">
                  Thêm sinh viên vào lớp bằng MSSV
                </h2>
                <button
                  type="button"
                  disabled={isImportingExcel}
                  onClick={openStudentPicker}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8E4] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                >
                  <Search className="h-3.5 w-3.5" />
                  Tìm SV
                </button>
              </div>

              {/* Quick single MSSV add */}
              <form
                onSubmit={(e) => void handleQuickAddMssv(e)}
                className="mt-3.5 flex gap-2"
              >
                <input
                  type="text"
                  value={quickMssv}
                  onChange={(e) => setQuickMssv(e.target.value)}
                  placeholder="Nhập nhanh MSSV (VD: 100001)..."
                  className="flex-1 rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={addingMssv || !quickMssv.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-50"
                >
                  {addingMssv ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  Thêm
                </button>
              </form>

              {/* Excel import + Template download */}
              <div className="mt-3.5 grid gap-3 sm:grid-cols-[1fr_auto]">
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => void handleExcelFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isImportingExcel}
                  onClick={() => excelInputRef.current?.click()}
                  className="flex items-center gap-3 rounded-2xl border border-[#B7D8BA] bg-[#EDF6ED] p-3.5 text-left transition hover:bg-[#E1F1E1] disabled:opacity-60"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B3B2E] text-white">
                    {isImportingExcel ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1B3B2E]">
                      Nhập danh sách lớp bằng mã số sinh viên
                    </p>
                    <p className="text-xs text-[#50635D]">
                      {isImportingExcel
                        ? `Đang nhập ${importProgress.done}/${importProgress.total} MSSV...`
                        : "Chọn file Excel (.xlsx)"}
                    </p>
                  </div>
                </button>

                <a
                  href="/templates/lecture_mssv.xlsx"
                  download="lecture_mssv.xlsx"
                  className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-[#E2E8E4] bg-[#F7F9F7] px-5 py-3 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                >
                  <Download className="h-5 w-5" />
                  Tải file mẫu
                </a>
              </div>
            </div>

            {/* Active Students */}
            <div>
              <h3 className="mb-2.5 text-sm font-extrabold text-[#111827]">
                Sinh viên đang học ({activeStudents.length})
              </h3>
              {activeStudents.length === 0 ? (
                <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
                  Chưa có sinh viên nào trong lớp.
                  <br />
                  Nhập file Excel MSSV hoặc nhấn &quot;Tìm SV&quot; để thêm sinh
                  viên.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8E4] overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white">
                  {activeStudents.map((item) => {
                    const stu = item.student;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar
                            name={stu?.fullName}
                            avatarUrl={stu?.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#111827]">
                              {stu?.fullName ?? item.studentId}
                            </p>
                            <p className="truncate text-xs text-[#6B7280]">
                              MSSV:{" "}
                              <strong className="font-mono text-[#374151]">
                                {getStudentCodeText(stu)}
                              </strong>{" "}
                              • {stu?.email ?? ""}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveStudent(item)}
                          title="Xoá khỏi lớp"
                          className="rounded-lg p-2 text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inactive Students */}
            {inactiveStudents.length > 0 && (
              <div>
                <h3 className="mb-2.5 text-sm font-extrabold text-[#6B7280]">
                  Đã xoá / rút lớp ({inactiveStudents.length})
                </h3>
                <div className="divide-y divide-[#E2E8E4] overflow-hidden rounded-2xl border border-[#E2E8E4] bg-[#F9FAF9]">
                  {inactiveStudents.map((item) => {
                    const stu = item.student;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#374151]">
                            {stu?.fullName ?? item.studentId}
                          </p>
                          <p className="truncate text-xs text-[#6B7280]">
                            MSSV: {getStudentCodeText(stu)} • Trạng thái:{" "}
                            {item.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreStudent(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Khôi phục
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === "assignments" ? (
          <div className="space-y-3">
            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
                Chưa có bài tập nào. Nhấn &quot;Tạo bài tập&quot; để thêm mới.
              </div>
            ) : (
              assignments.map((assignment, idx) => {
                const subCount = allSubmissions.filter(
                  (s) => s.assignmentId === assignment.id
                ).length;
                const cfg = parseAssignmentExamConfig(assignment);
                const scheduleText =
                  cfg.openAt || cfg.closeAt
                    ? `${cfg.openAt ? formatDateTimeVi(cfg.openAt) : "..."} - ${cfg.closeAt ? formatDateTimeVi(cfg.closeAt) : "..."}`
                    : assignment.dueDate
                      ? formatDateTimeVi(assignment.dueDate)
                      : "Chưa đặt lịch";

                return (
                  <div
                    key={assignment.id}
                    className="flex flex-col gap-3 rounded-2xl border border-[#E2E8E4] bg-white p-4 transition hover:border-[#1B3B2E] sm:flex-row sm:items-center"
                  >
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDF6ED] text-sm font-extrabold text-[#1B3B2E]">
                      {idx + 1}
                    </span>
                    <Link
                      href={`/gv/lop/${classId}/bai-tap/${assignment.id}`}
                      className="min-w-0 flex-1"
                    >
                      <h3 className="text-base font-bold text-[#111827] hover:text-[#1B3B2E]">
                        {assignment.title}
                      </h3>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-[#374151]">
                        <span>
                          <strong>Điểm tối đa:</strong> {assignment.maxScore}
                        </span>
                        <span>
                          <strong>Số câu hỏi:</strong> {cfg.questions.length}
                        </span>
                        <span>
                          <strong>Bài nộp:</strong> {subCount}/
                          {activeStudents.length}
                        </span>
                        <span>
                          <strong>Kíp thi:</strong> {scheduleText}
                        </span>
                      </div>
                    </Link>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/gv/lop/${classId}/bai-tap/${assignment.id}`}
                        className="rounded-xl bg-[#EDF6ED] px-3 py-2 text-xs font-bold text-[#1B3B2E] hover:bg-[#DBEDDB]"
                      >
                        Kíp thi & Bài nộp
                      </Link>
                      <button
                        type="button"
                        onClick={() => openAssignmentModal(assignment)}
                        title="Sửa bài tập"
                        className="rounded-lg p-2 text-[#50635D] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAssignment(assignment)}
                        title="Xoá bài tập"
                        className="rounded-lg p-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          /* Analytics Tab */
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E2E8E4] bg-white p-6">
              <h2 className="text-base font-extrabold text-[#111827]">
                Phân tích năng lực lớp {classModel?.name}
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-4 text-center">
                <div className="rounded-xl border border-[#E2E8E4] bg-[#F9FAF9] p-4">
                  <p className="text-3xl font-extrabold text-[#1B3B2E]">
                    {activeStudents.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#6B7280]">
                    Sĩ số hiện tại
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E8E4] bg-[#F9FAF9] p-4">
                  <p className="text-3xl font-extrabold text-[#1B3B2E]">
                    {Math.round(completionRate * 100)}%
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#6B7280]">
                    Tỉ lệ nộp bài
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E8E4] bg-[#F9FAF9] p-4">
                  <p className="text-3xl font-extrabold text-[#1B3B2E]">
                    {avgScore == null ? "--" : avgScore.toFixed(1)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#6B7280]">
                    Điểm TB
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#C9DEC2] bg-[#EDF6ED] p-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#1B3B2E]" />
                <h3 className="text-sm font-extrabold text-[#1B3B2E]">
                  Phân tích lớp học bằng AI
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#374151]">
                Khu vực dành cho đội ngũ kỹ sư AI tích hợp tính năng phân tích
                năng lực lớp học và gợi ý kiến thức trọng tâm.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Student Picker Modal */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Tìm & chọn sinh viên vào lớp"
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23]"
          >
            Xong
          </button>
        }
      >
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void searchPicker(pickerQuery);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder="Tìm theo MSSV, họ tên hoặc email"
              className="flex-1 rounded-xl border border-[#CFD8D3] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#1B3B2E] px-4 py-2 text-sm font-bold text-white"
            >
              Tìm
            </button>
          </form>

          {pickerLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-[#1B3B2E]" />
            </div>
          ) : pickerStudents.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#6B7280]">
              Không tìm thấy tài khoản sinh viên nào.
            </p>
          ) : (
            <div className="max-h-80 divide-y divide-[#E2E8E4] overflow-y-auto rounded-xl border border-[#E2E8E4]">
              {pickerStudents.map((stu) => {
                const isAdded = activeStudentIds.has(stu.id);
                const isBusy = addingStudentId === stu.id;
                return (
                  <div
                    key={stu.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#111827]">
                        {stu.fullName}
                      </p>
                      <p className="truncate text-xs text-[#6B7280]">
                        MSSV: {getStudentCodeText(stu)} • {stu.email}
                      </p>
                    </div>
                    {isAdded ? (
                      <span className="shrink-0 rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#15803D]">
                        Đã trong lớp
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleEnrollFromPicker(stu)}
                        className="shrink-0 rounded-xl bg-[#EDF6ED] px-3.5 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#1B3B2E] hover:text-white disabled:opacity-50"
                      >
                        {isBusy ? "..." : "Thêm"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Excel Import Summary Modal */}
      <Modal
        open={Boolean(importSummary)}
        onClose={() => setImportSummary(null)}
        title="Kết quả nhập danh sách MSSV"
        footer={
          <button
            type="button"
            onClick={() => setImportSummary(null)}
            className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white"
          >
            Đóng
          </button>
        }
      >
        {importSummary && (
          <div className="space-y-2 text-sm text-[#374151]">
            <p className="font-bold text-[#111827]">
              File: {importSummary.fileName}
            </p>
            <p>• Tổng MSSV đọc được: {importSummary.totalCount}</p>
            <p>• Đã thêm vào lớp: {importSummary.addedCount}</p>
            {importSummary.alreadyCount > 0 && (
              <p>• Đã có trong lớp: {importSummary.alreadyCount}</p>
            )}
            <p>• Không thành công: {importSummary.failedEntries.length}</p>
            <p className="pt-2 font-bold text-[#111827]">Chi tiết MSSV lỗi:</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
              {importSummary.failedEntries.slice(0, 20).map((f) => (
                <p key={f.code}>
                  • {f.code}: {f.reason}
                </p>
              ))}
              {importSummary.failedEntries.length > 20 && (
                <p>
                  ... và {importSummary.failedEntries.length - 20} MSSV khác.
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Assignment Form Modal */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={editingAssign ? "Cập nhật bài tập" : "Tạo bài tập"}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="assignment-form"
              disabled={savingAssign}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
            >
              {savingAssign && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingAssign ? "Lưu" : "Tạo"}
            </button>
          </>
        }
      >
        <form
          id="assignment-form"
          onSubmit={(e) => void handleSaveAssignment(e)}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111827]">
              Tiêu đề *
            </label>
            <input
              type="text"
              value={assignTitle}
              onChange={(e) => setAssignTitle(e.target.value)}
              placeholder="VD: Kiểm tra giữa kỳ Giải tích 1"
              required
              className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111827]">
              Mô tả / Yêu cầu
            </label>
            <textarea
              rows={3}
              value={assignDesc}
              onChange={(e) => setAssignDesc(e.target.value)}
              className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Điểm tối đa *
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={assignMaxScore}
                onChange={(e) => setAssignMaxScore(e.target.value)}
                required
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Hạn nộp (tuỳ chọn)
              </label>
              <input
                type="date"
                value={assignDueDate}
                onChange={(e) => setAssignDueDate(e.target.value)}
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
          </div>
        </form>
      </Modal>
    </LecturerShell>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 border-b-[2.5px] px-4 py-2.5 text-sm font-bold transition ${
        active
          ? "border-[#1B3B2E] text-[#1B3B2E]"
          : "border-transparent text-[#6B7280] hover:text-[#111827]"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
