"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { StudentShell } from "@/components/student/StudentShell";
import {
  type ClassStudentModel,
  getClassCodeLabel,
} from "@/lib/models/domain";
import { classStudentsService } from "@/lib/services/class-students";
import { extractErrorMessage } from "@/lib/utils/format";

export default function StudentClassesPage() {
  const { profile } = useAuth();
  const toast = useToast();
  const [enrollments, setEnrollments] = useState<ClassStudentModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadClasses = useCallback(async () => {
    if (!profile) return;
    setIsLoading(true);
    try {
      const list = await classStudentsService.getClassesForStudent(profile.id);
      setEnrollments(list);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [profile, toast]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const validEnrollments = enrollments.filter((e) => e.classInfo != null);

  return (
    <StudentShell
      onRefresh={() => void loadClasses()}
      isRefreshing={isLoading}
    >
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
            Lớp học ({validEnrollments.length})
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Chọn một lớp học để xem danh sách kíp thi / bài tập và làm bài.
          </p>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : validEnrollments.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
            Bạn chưa được thêm vào lớp học nào.
            <br />
            Hãy cung cấp MSSV ở mục Tổng quan cho giảng viên.
          </div>
        ) : (
          <div className="grid gap-3.5 md:grid-cols-2">
            {validEnrollments.map((enrollment, idx) => {
              const cls = enrollment.classInfo!;
              const courseName = cls.course?.name.trim() ?? "";
              const titleText = courseName || cls.name;
              return (
                <Link
                  key={cls.id}
                  href={`/sv/lop/${cls.id}`}
                  className="group flex items-start gap-3.5 rounded-2xl border border-[#E2E8E4] bg-white p-5 transition hover:border-[#1B3B2E] hover:shadow-xs"
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16A34A]/15 text-sm font-extrabold text-[#16A34A]">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-bold text-[#111827] group-hover:text-[#1B3B2E]">
                      {titleText}
                    </h2>
                    <div className="mt-2 space-y-0.5 text-xs text-[#374151]">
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
    </StudentShell>
  );
}
