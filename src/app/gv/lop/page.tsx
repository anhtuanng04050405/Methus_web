"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Edit3, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import {
  ClassFormModal,
  type ClassFormValues,
} from "@/components/lecturer/ClassFormModal";
import { Modal } from "@/components/ui/Modal";
import {
  type ClassModel,
  type CourseModel,
  getClassCodeLabel,
  getClassStatusLabel,
} from "@/lib/models/domain";
import { classesService } from "@/lib/services/classes";
import { coursesService } from "@/lib/services/courses";
import { classStudentsService } from "@/lib/services/class-students";
import { extractErrorMessage } from "@/lib/utils/format";

export default function LecturerClassesPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [classes, setClasses] = useState<ClassModel[]>([]);
  const [courses, setCourses] = useState<CourseModel[]>([]);
  const [studentCountByClass, setStudentCountByClass] = useState<
    Record<string, number>
  >({});
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassModel | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setIsLoading(true);
    try {
      const [clsList, courseList] = await Promise.all([
        classesService.getByLecturer(profile.id),
        coursesService.getAll(),
      ]);
      const counts: Record<string, number> = {};
      if (clsList.length > 0) {
        const enrollments = await classStudentsService.getStudentsByClasses(
          clsList.map((c) => c.id)
        );
        for (const e of enrollments) {
          counts[e.classId] = (counts[e.classId] ?? 0) + 1;
        }
      }
      setClasses(clsList);
      setCourses(courseList);
      setStudentCountByClass(counts);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [profile, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await classesService.delete(deleteTarget.id);
      toast.showSuccess("Đã xoá lớp học.");
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    }
  };

  const filtered = classes.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      getClassCodeLabel(c).toLowerCase().includes(q) ||
      c.semester.toLowerCase().includes(q) ||
      (c.course?.name.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <LecturerShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
              Lớp học của tôi ({classes.length})
            </h1>
            <p className="mt-0.5 text-sm text-[#6B7280]">
              Quản lý sinh viên theo MSSV, bài tập, kíp thi và năng lực từng
              lớp.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (courses.length === 0) {
                toast.showError(
                  "Chưa có học phần nào. Vui lòng tạo học phần ở Dashboard trước khi tạo lớp."
                );
                return;
              }
              setEditingClass(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#142D23]"
          >
            <Plus className="h-4 w-4" />
            Tạo lớp
          </button>
        </div>

        {classes.length > 0 && (
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên lớp, mã lớp, học phần, học kỳ..."
              className="w-full rounded-xl border border-[#CFD8D3] bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#1B3B2E]"
            />
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
            {classes.length === 0
              ? 'Chưa có lớp học nào. Nhấn "Tạo lớp" để bắt đầu và thêm sinh viên bằng MSSV.'
              : "Không tìm thấy lớp học phù hợp."}
          </div>
        ) : (
          <div className="grid gap-3.5 md:grid-cols-2">
            {filtered.map((cls) => {
              const studentCount = studentCountByClass[cls.id] ?? 0;
              const courseName = cls.course?.name.trim() ?? "";
              return (
                <div
                  key={cls.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E2E8E4] bg-white p-5 transition hover:border-[#1B3B2E]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/gv/lop/${cls.id}`}
                        className="text-base font-bold text-[#111827] hover:text-[#1B3B2E]"
                      >
                        Mã lớp: {getClassCodeLabel(cls)}
                        {courseName ? ` - Môn: ${courseName}` : ""}
                      </Link>
                      <span className="shrink-0 rounded-full bg-[#EDF6ED] px-2.5 py-0.5 text-[11px] font-bold text-[#1B3B2E]">
                        {getClassStatusLabel(cls.status)}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-[#374151]">
                      <p>
                        <strong>Lớp:</strong> {cls.name}
                      </p>
                      <p>
                        <strong>Học kì:</strong> {cls.semester}
                        {cls.room ? ` • Phòng: ${cls.room}` : ""}
                      </p>
                      <p>
                        <strong>Số sinh viên:</strong> {studentCount}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E2E8E4] pt-3">
                    <Link
                      href={`/gv/lop/${cls.id}`}
                      className="rounded-xl bg-[#EDF6ED] px-3.5 py-2 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#DBEDDB]"
                    >
                      Mở lớp & Thêm sinh viên
                    </Link>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingClass(cls);
                          setModalOpen(true);
                        }}
                        className="rounded-lg p-2 text-[#50635D] hover:bg-[#F3F6F4] hover:text-[#1B3B2E]"
                        title="Sửa lớp học"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(cls)}
                        className="rounded-lg p-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                        title="Xoá lớp học"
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
      </div>

      <ClassFormModal
        open={modalOpen}
        existing={editingClass}
        courses={courses}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveClass}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Xoá lớp học?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-bold text-white hover:bg-[#B91C1C]"
            >
              Xoá
            </button>
          </>
        }
      >
        {deleteTarget && (
          <p className="text-sm text-[#374151]">
            Bạn có chắc muốn xoá lớp{" "}
            <strong>&quot;{deleteTarget.name}&quot;</strong> (
            {getClassCodeLabel(deleteTarget)})?
          </p>
        )}
      </Modal>
    </LecturerShell>
  );
}
