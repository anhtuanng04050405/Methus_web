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
import {
  getWrongInterviewRecords,
  getWrongQuestionsFrom,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { classStudentsService } from "@/lib/services/class-students";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage } from "@/lib/utils/format";

interface ClassWrongSummary {
  totalAssignments: number;
  completedQuizCount: number;
  assignmentsWithWrongCount: number;
  totalWrongQuestions: number;
  totalWrongInterviewQuestions: number;
  pendingInterviewCount: number;
}

export default function StudentWrongQuestionsPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [enrollments, setEnrollments] = useState<ClassStudentModel[]>([]);
  const [summaryByClass, setSummaryByClass] = useState<
    Record<string, ClassWrongSummary>
  >({});
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setIsLoading(true);
    try {
      const list = await classStudentsService.getClassesForStudent(profile.id);
      setEnrollments(list);

      const classIds = Array.from(
        new Set(list.filter((e) => e.classInfo).map((e) => e.classInfo!.id))
      );
      if (classIds.length === 0) {
        setSummaryByClass({});
        return;
      }

      const [assignments, submissions] = await Promise.all([
        assignmentsService.getByClasses(classIds),
        submissionsService.getByStudent(profile.id),
      ]);

      const subByAssignment = Object.fromEntries(
        submissions.map((s) => [s.assignmentId, s])
      );

      const stats: Record<string, ClassWrongSummary> = {};
      for (const cid of classIds) {
        stats[cid] = {
          totalAssignments: 0,
          completedQuizCount: 0,
          assignmentsWithWrongCount: 0,
          totalWrongQuestions: 0,
          totalWrongInterviewQuestions: 0,
          pendingInterviewCount: 0,
        };
      }

      for (const assignment of assignments) {
        const cur = stats[assignment.classId];
        if (!cur) continue;
        cur.totalAssignments += 1;
        const sub = subByAssignment[assignment.id];
        if (!sub) continue;

        const quiz = resolveQuizDataFromSubmission(sub);
        const config = parseAssignmentExamConfig(assignment);
        if (!quiz || !quiz.interviewCompleted) {
          cur.pendingInterviewCount += 1;
          continue;
        }
        if (config.questions.length === 0) continue;

        const examQuestions = resolveQuestionsForSubmission(config, quiz);
        const wrongCount = getWrongQuestionsFrom(quiz, examQuestions).length;
        const wrongInterviewCount = getWrongInterviewRecords(quiz).length;
        const hasAnyWrong = wrongCount > 0 || wrongInterviewCount > 0;

        cur.completedQuizCount += 1;
        if (hasAnyWrong) cur.assignmentsWithWrongCount += 1;
        cur.totalWrongQuestions += wrongCount;
        cur.totalWrongInterviewQuestions += wrongInterviewCount;
      }

      setSummaryByClass(stats);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [profile, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const validEnrollments = enrollments.filter((e) => e.classInfo != null);

  return (
    <StudentShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827]">
            Câu sai theo lớp học
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Tổng hợp câu trắc nghiệm và câu vấn đáp làm sai từ các bài đã hoàn
            thành.
          </p>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
          </div>
        ) : validEnrollments.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
            Bạn chưa tham gia lớp học nào nên chưa có dữ liệu câu sai.
          </div>
        ) : (
          <div className="grid gap-3.5 md:grid-cols-2">
            {validEnrollments.map((enrollment, idx) => {
              const cls = enrollment.classInfo!;
              const courseName = cls.course?.name.trim() ?? "";
              const titleText = courseName || cls.name;
              const summary = summaryByClass[cls.id];

              let wrongSummaryText = "Chưa có bài hoàn thành";
              let wrongSummaryCls = "text-[#6B7280]";
              if (summary) {
                const totalCombined =
                  summary.totalWrongQuestions +
                  summary.totalWrongInterviewQuestions;
                if (totalCombined > 0) {
                  wrongSummaryText = `${totalCombined} câu sai (${summary.assignmentsWithWrongCount} bài)`;
                  wrongSummaryCls = "text-[#B91C1C]";
                } else if (summary.completedQuizCount > 0) {
                  wrongSummaryText = `Không có câu sai (${summary.completedQuizCount} bài đã làm)`;
                  wrongSummaryCls = "text-[#15803D]";
                } else if (summary.pendingInterviewCount > 0) {
                  wrongSummaryText = `Còn ${summary.pendingInterviewCount} bài chưa xong vấn đáp`;
                  wrongSummaryCls = "text-[#B45309]";
                }
              }

              return (
                <Link
                  key={cls.id}
                  href={`/sv/cau-sai/${cls.id}`}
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
                      <p>
                        <strong>Câu sai:</strong>{" "}
                        <span className={`font-semibold ${wrongSummaryCls}`}>
                          {wrongSummaryText}
                        </span>
                      </p>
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
