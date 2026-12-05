"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Edit3,
  Loader2,
  Plus,
  School,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import {
  ClassFormModal,
  type ClassFormValues,
} from "@/components/lecturer/ClassFormModal";
import {
  CourseFormModal,
  type CourseFormValues,
} from "@/components/lecturer/CourseFormModal";
import { Modal } from "@/components/ui/Modal";
import {
  type ClassModel,
  type CourseModel,
  getClassCodeLabel,
  getCourseCodeLabel,
  isSubmissionGraded,
} from "@/lib/models/domain";
import { classesService } from "@/lib/services/classes";
import { coursesService } from "@/lib/services/courses";
import { classStudentsService } from "@/lib/services/class-students";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage } from "@/lib/utils/format";

export default function LecturerDashboardPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [classes, setClasses] = useState<ClassModel[]>([]);
  const [courses, setCourses] = useState<CourseModel[]>([]);
  const [studentCountByClass, setStudentCountByClass] = useState<
    Record<string, number>
  >({});
  const [totalActiveStudents, setTotalActiveStudents] = useState(0);
  const [totalAssignments, setTotalAssignments] = useState(0);
  const [ungradedSubmissions, setUngradedSubmissions] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassModel | null>(null);
  const [deleteClassTarget, setDeleteClassTarget] = useState<ClassModel | null>(
    null
  );

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseModel | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setIsLoading(true);
    try {
      const [clsList, courseList] = await Promise.all([
        classesService.getByLecturer(profile.id),
        coursesService.getAll(),
      ]);
      const classIds = clsList.map((c) => c.id);

      const counts: Record<string, number> = {};
      let totalStu = 0;
      let totalAssign = 0;
      let ungraded = 0;

      if (classIds.length > 0) {
        try {
          const [enrollments, assignments] = await Promise.all([
            classStudentsService.getStudentsByClasses(classIds),
            assignmentsService.getByClasses(classIds),
          ]);
          totalStu = enrollments.length;
          totalAssign = assignments.length;
          for (const e of enrollments) {
            counts[e.classId] = (counts[e.classId] ?? 0) + 1;
          }
          if (assignments.length > 0) {
            const subs = await submissionsService.getByAssignments(
              assignments.map((a) => a.id)
            );
            ungraded = subs.filter((s) => !isSubmissionGraded(s)).length;
          }
        } catch {
          // Ignore partial error
        }
      }

      setClasses(clsList);
      setCourses(courseList);
      setStudentCountByClass(counts);
      setTotalActiveStudents(totalStu);
      setTotalAssignments(totalAssign);
      setUngradedSubmissions(ungraded);
    } catch (error) {
      toast.showError(`Lỗi tải dữ liệu: ${extractErrorMessage(error)}`);
    } finally {
      setIsLoading(false);
    }
  }, [profile, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateClass = () => {
    if (courses.length === 0) {
      toast.showError(
        "Chưa có học phần nào. Vui lòng tạo học phần trước khi tạo lớp."
      );
      return;
    }
    setEditingClass(null);
    setClassModalOpen(true);
  };

  const handleSaveClass = async (values: ClassFormValues) => {
    if (!profile) return;
    try {
      if (!editingClass) {
        await classesService.create({
          courseId: values.courseId,
          lecturerId: profile.id,
          name: values.name,
          semester: values.semester,
          room: values.room,
        });
        toast.showSuccess("Đã tạo lớp học mới.");
      } else {
        await classesService.update(editingClass.id, {
          courseId: values.courseId,
          clearCourse: values.courseId == null,
          name: values.name,
          semester: values.semester,
          room: values.room,
          status: values.status,
        });
        toast.showSuccess("Đã cập nhật lớp học.");
      }
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  const handleDeleteClass = async () => {
    if (!deleteClassTarget) return;
    try {
      await classesService.delete(deleteClassTarget.id);
      toast.showSuccess("Đã xoá lớp học.");
      setDeleteClassTarget(null);
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  const handleSaveCourse = async (values: CourseFormValues) => {
    try {
      if (!editingCourse) {
        await coursesService.create({
          name: values.name,
          credits: values.credits,
          description: values.description,
        });
        toast.showSuccess("Đã thêm môn học.");
      } else {
        await coursesService.update(editingCourse.id, {
          name: values.name,
          credits: values.credits,
          description: values.description,
        });
        toast.showSuccess("Đã cập nhật môn học.");
      }
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  const handleDeleteCourse = async (course: CourseModel) => {
    if (!window.confirm(`Bạn có chắc muốn xoá môn học "${course.name}"?`)) {
      return;
    }
    try {
      await coursesService.delete(course.id);
      toast.showSuccess("Đã xoá môn học.");
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  return (
    <LecturerShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
            Tổng quan Giảng viên
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Theo dõi lớp phụ trách, sĩ số sinh viên, bài tập và quản lý danh mục
            học phần.
          </p>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <KpiCard
            icon={<School className="h-5 w-5" />}
            label="Lớp phụ trách"
            value={String(classes.length)}
            colorCls="bg-[#1B3B2E]/10 text-[#1B3B2E]"
          />
          <KpiCard
            icon={<Users className="h-5 w-5" />}
            label="Tổng sinh viên"
            value={String(totalActiveStudents)}
            colorCls="bg-[#16A34A]/12 text-[#16A34A]"
          />
          <KpiCard
            icon={<ClipboardList className="h-5 w-5" />}
            label="Bài tập đã giao"
            value={String(totalAssignments)}
            colorCls="bg-[#7C3AED]/12 text-[#7C3AED]"
          />
          <KpiCard
            icon={<ClipboardCheck className="h-5 w-5" />}
            label="Bài chờ chấm"
            value={String(ungradedSubmissions)}
            colorCls="bg-[#D97706]/12 text-[#D97706]"
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : (
          <>
            {/* Lớp học của tôi */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#111827]">
                  Lớp học của tôi ({classes.length})
                </h2>
                <div className="flex items-center gap-2">
                  <Link
                    href="/gv/lop"
                    className="text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
                  >
                    Xem tất cả
                  </Link>
                  <button
                    type="button"
                    onClick={openCreateClass}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#142D23]"
                  >
                    <Plus className="h-4 w-4" />
                    Tạo lớp
                  </button>
                </div>
              </div>

              {classes.length === 0 ? (
                <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
                  Chưa có lớp học nào. Nhấn &quot;Tạo lớp&quot; để bắt đầu.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-3">
                  {classes.slice(0, 6).map((cls) => {
                    const studentCount = studentCountByClass[cls.id] ?? 0;
                    const courseName = cls.course?.name.trim() ?? "";
                    return (
                      <div
                        key={cls.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#E2E8E4] bg-white p-4 transition hover:border-[#1B3B2E]"
                      >
                        <div>
                          <Link
                            href={`/gv/lop/${cls.id}`}
                            className="block text-sm font-bold text-[#111827] hover:text-[#1B3B2E]"
                          >
                            Mã lớp: {getClassCodeLabel(cls)}
                            {courseName ? ` - Môn: ${courseName}` : ""}
                          </Link>
                          <div className="mt-2 space-y-0.5 text-xs text-[#374151]">
                            <p>
                              <strong>Lớp:</strong> {cls.name}
                            </p>
                            <p>
                              <strong>Học kì:</strong> {cls.semester}
                            </p>
                            <p>
                              <strong>Số sinh viên:</strong> {studentCount}
                            </p>
                          </div>
                        </div>
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E2E8E4] pt-3">
                          <Link
                            href={`/gv/lop/${cls.id}`}
                            className="rounded-lg bg-[#EDF6ED] px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#DBEDDB]"
                          >
                            Mở lớp
                          </Link>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Sửa lớp học"
                              onClick={() => {
                                setEditingClass(cls);
                                setClassModalOpen(true);
                              }}
                              className="rounded-lg p-1.5 text-[#50635D] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Xoá lớp học"
                              onClick={() => setDeleteClassTarget(cls)}
                              className="rounded-lg p-1.5 text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quản lý học phần */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#111827]">
                  Quản lý học phần ({courses.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCourse(null);
                    setCourseModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B3B2E] bg-white px-3.5 py-2 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                >
                  <Plus className="h-4 w-4" />
                  Tạo học phần
                </button>
              </div>

              {courses.length === 0 ? (
                <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
                  Chưa có học phần nào. Nhấn &quot;Tạo học phần&quot; để tạo mới.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8E4] overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white">
                  {courses.map((course) => (
                    <div
                      key={course.id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EDF6ED] text-[#1B3B2E]">
                          <BookOpen className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#111827]">
                            {getCourseCodeLabel(course)} - {course.name}
                          </p>
                          <p className="truncate text-xs text-[#6B7280]">
                            {course.credits} tín chỉ
                            {course.description
                              ? ` • ${course.description}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          title="Sửa môn học"
                          onClick={() => {
                            setEditingCourse(course);
                            setCourseModalOpen(true);
                          }}
                          className="rounded-lg p-2 text-[#50635D] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Xoá môn học"
                          onClick={() => void handleDeleteCourse(course)}
                          className="rounded-lg p-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Modals */}
      <ClassFormModal
        open={classModalOpen}
        existing={editingClass}
        courses={courses}
        onClose={() => setClassModalOpen(false)}
        onSubmit={handleSaveClass}
      />

      <CourseFormModal
        open={courseModalOpen}
        existing={editingCourse}
        onClose={() => setCourseModalOpen(false)}
        onSubmit={handleSaveCourse}
      />

      <Modal
        open={Boolean(deleteClassTarget)}
        onClose={() => setDeleteClassTarget(null)}
        title="Xoá lớp học?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteClassTarget(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteClass()}
              className="rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-bold text-white hover:bg-[#B91C1C]"
            >
              Xoá
            </button>
          </>
        }
      >
        {deleteClassTarget && (
          <p className="text-sm text-[#374151]">
            Bạn có chắc muốn xoá lớp{" "}
            <strong>&quot;{deleteClassTarget.name}&quot;</strong> (
            {getClassCodeLabel(deleteClassTarget)})?
          </p>
        )}
      </Modal>
    </LecturerShell>
  );
}

function KpiCard({
  icon,
  label,
  value,
  colorCls,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  colorCls: string;
}) {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-[#E2E8E4] bg-white p-4">
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${colorCls}`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-extrabold leading-tight text-[#111827]">
          {value}
        </p>
        <p className="truncate text-xs font-medium text-[#6B7280]">{label}</p>
      </div>
    </div>
  );
}
