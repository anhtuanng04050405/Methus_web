"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Loader2,
  Maximize2,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LatexText } from "@/components/ui/LatexText";
import { Modal } from "@/components/ui/Modal";
import type { AssignmentModel } from "@/lib/models/domain";
import {
  type AssignmentExamConfig,
  type ExamQuestion,
  type StudentQuizSubmissionData,
  SUBMIT_REASON_LEFT_SCREEN,
  SUBMIT_REASON_MANUAL,
  SUBMIT_REASON_TIMEOUT,
  computeExamDeadlineFrom,
  encodeQuizSubmissionContent,
  evaluateQuizSubmission,
  generateAttemptQuestions,
  getExamWindowStatusAt,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { extractErrorMessage, formatCountdown } from "@/lib/utils/format";

export default function StudentExamTakingPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [examConfig, setExamConfig] = useState<AssignmentExamConfig | null>(
    null
  );
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [trueFalseAnswers, setTrueFalseAnswers] = useState<
    Record<string, Record<string, boolean>>
  >({});

  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [fullscreenReady, setFullscreenReady] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [backWarningOpen, setBackWarningOpen] = useState(false);

  const startedAtRef = useRef<Date>(new Date());
  const deadlineRef = useRef<Date>(new Date());
  const hasStartedExamRef = useRef(false);
  const hasSubmittedRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const answersRef = useRef(answers);
  const tfAnswersRef = useRef(trueFalseAnswers);
  const questionsRef = useRef(questions);
  const assignmentRef = useRef(assignment);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    tfAnswersRef.current = trueFalseAnswers;
  }, [trueFalseAnswers]);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);
  useEffect(() => {
    assignmentRef.current = assignment;
  }, [assignment]);

  const submitExam = useCallback(
    async (autoSubmitted: boolean, submitReason?: string) => {
      if (isSubmittingRef.current || hasSubmittedRef.current || !profile) return;
      const curAssignment = assignmentRef.current;
      if (!curAssignment) return;

      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setConfirmOpen(false);
      setBackWarningOpen(false);

      const effectiveReason =
        submitReason ??
        (autoSubmitted ? SUBMIT_REASON_TIMEOUT : SUBMIT_REASON_MANUAL);
      const curQuestions = questionsRef.current;
      const selectedNumbers = curQuestions.map((q) => q.number);
      const now = new Date();
      const curAnswers = { ...answersRef.current };
      const curTf: Record<string, Record<string, boolean>> = {};
      for (const [k, v] of Object.entries(tfAnswersRef.current)) {
        curTf[k] = { ...v };
      }

      const draft: StudentQuizSubmissionData = {
        answers: curAnswers,
        trueFalseAnswers: curTf,
        selectedQuestionNumbers: selectedNumbers,
        note: "",
        autoSubmitted,
        submitReason: effectiveReason,
        startedAt: startedAtRef.current,
        submittedAt: now,
        interviewCompleted: false,
        interviewRecords: [],
      };

      const evalResult = evaluateQuizSubmission(
        draft,
        curQuestions,
        curAssignment.maxScore
      );
      const finalData: StudentQuizSubmissionData = {
        ...draft,
        autoScore: evalResult.autoScore,
      };

      try {
        try {
          await submissionsService.create({
            assignmentId: curAssignment.id,
            studentId: profile.id,
            content: encodeQuizSubmissionContent(finalData),
            quizAnswers: {
              answers: finalData.answers,
              ...(Object.keys(curTf).length > 0
                ? { trueFalseAnswers: curTf }
                : {}),
              ...(selectedNumbers.length > 0
                ? { questionNumbers: selectedNumbers }
                : {}),
            },
            autoScore: evalResult.autoScore,
            submitReason: effectiveReason,
          });
        } catch {
          const existing = await submissionsService.getByAssignmentAndStudent({
            assignmentId: curAssignment.id,
            studentId: profile.id,
          });
          if (!existing) throw new Error("Không thể lưu bài nộp.");
        }

        hasSubmittedRef.current = true;
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen();
          }
        } catch {
          // Ignore exit fullscreen errors
        }
        const query = new URLSearchParams({
          justSubmitted: "1",
          auto: autoSubmitted ? "1" : "0",
          reason: effectiveReason,
        });
        router.replace(
          `/sv/lop/${classId}/bai-tap/${curAssignment.id}/van-dap?${query.toString()}`
        );
      } catch (error) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        toast.showError(`Không thể nộp bài: ${extractErrorMessage(error)}`);
      }
    },
    [classId, profile, router, toast]
  );

  // Load assignment, check eligibility, start attempt
  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!profile || !assignmentId) return;
      try {
        const [a, existing] = await Promise.all([
          assignmentsService.getById(assignmentId),
          submissionsService.getByAssignmentAndStudent({
            assignmentId,
            studentId: profile.id,
          }),
        ]);
        if (!active) return;

        if (!a) {
          toast.showError("Không tìm thấy bài tập / kíp thi.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }

        if (existing) {
          hasSubmittedRef.current = true;
          const quiz = resolveQuizDataFromSubmission(existing);
          if (quiz?.interviewCompleted) {
            router.replace(
              `/sv/lop/${classId}/bai-tap/${assignmentId}/ket-qua`
            );
          } else {
            router.replace(
              `/sv/lop/${classId}/bai-tap/${assignmentId}/van-dap`
            );
          }
          return;
        }

        const cfg = parseAssignmentExamConfig(a);
        if (getExamWindowStatusAt(cfg, new Date()) !== "open") {
          toast.showError(
            "Kíp thi hiện không trong thời gian mở. Không thể làm bài."
          );
          router.replace(`/sv/lop/${classId}`);
          return;
        }

        const generated = generateAttemptQuestions(cfg);
        if (generated.length === 0) {
          toast.showError("Kíp thi chưa có câu hỏi nào.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }

        const alreadyFullscreen = Boolean(document.fullscreenElement);
        if (alreadyFullscreen) {
          const now = new Date();
          const deadline = computeExamDeadlineFrom(cfg, now);
          startedAtRef.current = now;
          deadlineRef.current = deadline;
          hasStartedExamRef.current = true;
          setRemainingSeconds(
            Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000))
          );
          setFullscreenReady(true);
        } else {
          setFullscreenReady(false);
        }

        setAssignment(a);
        setExamConfig(cfg);
        setQuestions(generated);
        setIsLoading(false);
      } catch (error) {
        if (!active) return;
        toast.showError(extractErrorMessage(error));
        router.replace(`/sv/lop/${classId}`);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [assignmentId, classId, profile, router, toast]);

  // Countdown Timer (only runs once fullscreen is active)
  useEffect(() => {
    if (isLoading || !fullscreenReady || hasSubmittedRef.current) return;
    if (remainingSeconds <= 0) {
      void submitExam(true, SUBMIT_REASON_TIMEOUT);
      return;
    }

    const id = window.setInterval(() => {
      if (hasSubmittedRef.current || isSubmittingRef.current) {
        window.clearInterval(id);
        return;
      }
      const left = Math.floor(
        (deadlineRef.current.getTime() - Date.now()) / 1000
      );
      if (left <= 0) {
        window.clearInterval(id);
        setRemainingSeconds(0);
        void submitExam(true, SUBMIT_REASON_TIMEOUT);
      } else {
        setRemainingSeconds(left);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [isLoading, fullscreenReady, remainingSeconds, submitExam]);

  // Anti-leave / tab-switch / exit-fullscreen auto-submit
  useEffect(() => {
    if (isLoading || !fullscreenReady) return;

    const handleVisibility = () => {
      if (
        document.hidden &&
        !hasSubmittedRef.current &&
        !isSubmittingRef.current
      ) {
        void submitExam(true, SUBMIT_REASON_LEFT_SCREEN);
      }
    };

    const handleFullscreenChange = () => {
      if (
        !document.fullscreenElement &&
        hasStartedExamRef.current &&
        !hasSubmittedRef.current &&
        !isSubmittingRef.current
      ) {
        void submitExam(true, SUBMIT_REASON_LEFT_SCREEN);
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasSubmittedRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    const handlePopState = () => {
      if (!hasSubmittedRef.current && !isSubmittingRef.current) {
        window.history.pushState(null, "", window.location.href);
        setBackWarningOpen(true);
      }
    };

    window.history.pushState(null, "", window.location.href);
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [isLoading, fullscreenReady, submitExam]);

  const handleRequestFullscreen = async () => {
    if (!examConfig) return;
    setFullscreenError(null);
    try {
      if (!document.documentElement.requestFullscreen) {
        setFullscreenError(
          "Trình duyệt của bạn không hỗ trợ chế độ toàn màn hình. Vui lòng sử dụng Chrome, Edge hoặc Firefox."
        );
        return;
      }
      await document.documentElement.requestFullscreen();
      const now = new Date();
      const deadline = computeExamDeadlineFrom(examConfig, now);
      startedAtRef.current = now;
      deadlineRef.current = deadline;
      hasStartedExamRef.current = true;
      setRemainingSeconds(
        Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000))
      );
      setFullscreenReady(true);
    } catch {
      setFullscreenError(
        "Không thể bật chế độ toàn màn hình. Vui lòng cho phép trình duyệt vào toàn màn hình và thử lại."
      );
    }
  };

  const answeredCount = questions.reduce((acc, q) => {
    if (isTrueFalseQuestion(q)) {
      const tf = trueFalseAnswers[String(q.number)];
      return acc + (tf && Object.keys(tf).length > 0 ? 1 : 0);
    }
    return acc + (answers[String(q.number)] ? 1 : 0);
  }, 0);

  const isQuestionAnswered = (q: ExamQuestion) => {
    if (isTrueFalseQuestion(q)) {
      const tf = trueFalseAnswers[String(q.number)];
      return Boolean(tf && Object.keys(tf).length > 0);
    }
    return Boolean(answers[String(q.number)]);
  };

  if (isLoading || !assignment || !examConfig) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">Đang chuẩn bị đề thi...</p>
      </div>
    );
  }

  if (!fullscreenReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7F1] p-6">
        <div className="w-full max-w-[480px] rounded-[20px] border border-[#E2E8E4] bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EDF6ED] text-[#1B3B2E]">
            <Maximize2 className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-[#111827]">
            Yêu cầu chế độ toàn màn hình
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#1B3B2E]">
            {assignment.title}
          </p>
          <p className="mt-2.5 text-sm leading-relaxed text-[#6B7280]">
            Để đảm bảo tính nghiêm túc của kíp thi, bạn bắt buộc phải bật{" "}
            <strong className="text-[#111827]">chế độ toàn màn hình</strong>{" "}
            trước khi xem đề và tính giờ. Nếu bạn thoát toàn màn hình (nhấn ESC)
            hoặc chuyển tab trong khi làm bài, hệ thống sẽ tự động nộp bài.
          </p>

          {fullscreenError && (
            <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              {fullscreenError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleRequestFullscreen()}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23]"
          >
            <Maximize2 className="h-4 w-4" />
            Bật toàn màn hình & Bắt đầu làm bài
          </button>

          <button
            type="button"
            onClick={() => router.replace(`/sv/lop/${classId}`)}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại lớp học
          </button>
        </div>
      </div>
    );
  }

  const isUrgent = remainingSeconds <= 60;
  const unansweredCount = questions.length - answeredCount;

  return (
    <div className="min-h-screen bg-[#F4F7F1] pb-16">
      {/* Sticky Dark Focus Topbar */}
      <header className="sticky top-0 z-40 border-b-2 border-[#2B5448] bg-[#162B28] text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#FFF0C9] px-2 py-0.5 text-[11px] font-extrabold text-[#674600]">
                TẬP TRUNG
              </span>
              <h1 className="truncate text-sm font-extrabold sm:text-base">
                {assignment.title}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-[#C8DDD6]">
              Đã trả lời {answeredCount}/{questions.length} câu • Điểm tối đa:{" "}
              {assignment.maxScore}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-sm font-extrabold tabular-nums ${
                isUrgent
                  ? "border-[#FCA5A5] bg-[#6D201A] text-[#FFD8D3]"
                  : "border-[#3F6D60] bg-[#24453F] text-[#D4F077]"
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4F077] px-4 py-2 text-sm font-extrabold text-[#162B28] transition hover:bg-[#C5E65E] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Nộp bài
            </button>
          </div>
        </div>

        {/* Anti-leave notice bar */}
        <div className="border-t border-[#284D45] bg-[#1E3A34] px-4 py-1.5 text-center text-[11.5px] text-[#D5E2DC]">
          <ShieldAlert className="mr-1 inline h-3.5 w-3.5 text-[#D4F077]" />
          Chế độ làm bài tập trung (Toàn màn hình): Thoát toàn màn hình (ESC),
          chuyển tab hoặc ẩn trình duyệt sẽ tự động nộp bài ngay lập tức.
        </div>
      </header>

      <div className="mx-auto mt-6 grid max-w-5xl gap-5 px-4 sm:px-6 lg:grid-cols-[1fr_240px]">
        {/* Question Cards */}
        <div className="space-y-4">
          {questions.map((q, idx) => {
            const displayNumber = idx + 1;
            const picked = answers[String(q.number)];
            const tfMap = trueFalseAnswers[String(q.number)] ?? {};

            return (
              <div
                key={`${q.number}-${idx}`}
                id={`exam-q-${displayNumber}`}
                className="scroll-mt-32 rounded-2xl border border-[#E2E8E4] bg-white p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-[#111827]">
                    <LatexText
                      text={q.question}
                      prefix={
                        <span className="font-bold text-[#1B3B2E]">
                          Câu {displayNumber}.{" "}
                        </span>
                      }
                    />
                  </div>
                  {isTrueFalseQuestion(q) && (
                    <span className="shrink-0 rounded-full bg-[#EDF6ED] px-2.5 py-0.5 text-[11px] font-bold text-[#1B3B2E]">
                      Đúng / Sai
                    </span>
                  )}
                </div>

                <div className="mt-3.5 space-y-2">
                  {isTrueFalseQuestion(q)
                    ? q.options.map((opt) => {
                        const labelKey = opt.label.toUpperCase();
                        const val = tfMap[labelKey];
                        const pickTf = (boolVal: boolean) => {
                          if (isSubmitting) return;
                          setTrueFalseAnswers((prev) => ({
                            ...prev,
                            [String(q.number)]: {
                              ...(prev[String(q.number)] ?? {}),
                              [labelKey]: boolVal,
                            },
                          }));
                        };
                        return (
                          <div
                            key={opt.label}
                            className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1 text-sm text-[#111827]">
                              <LatexText
                                text={opt.text}
                                prefix={
                                  <span className="font-semibold">
                                    {opt.label}.{" "}
                                  </span>
                                }
                              />
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => pickTf(true)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                  val === true
                                    ? "border-[#16A34A] bg-[#16A34A] text-white"
                                    : "border-[#E2E8E4] bg-white text-[#111827] hover:border-[#16A34A]"
                                }`}
                              >
                                Đúng
                              </button>
                              <button
                                type="button"
                                onClick={() => pickTf(false)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                  val === false
                                    ? "border-[#DC2626] bg-[#DC2626] text-white"
                                    : "border-[#E2E8E4] bg-white text-[#111827] hover:border-[#DC2626]"
                                }`}
                              >
                                Sai
                              </button>
                            </div>
                          </div>
                        );
                      })
                    : q.options.map((opt) => {
                        const isSelected = picked === opt.label;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [String(q.number)]: opt.label,
                              }))
                            }
                            className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                              isSelected
                                ? "border-[#1B3B2E] bg-[#EDF6ED] font-semibold text-[#111827]"
                                : "border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] hover:border-[#9FB0A2]"
                            }`}
                          >
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                                isSelected
                                  ? "border-[#1B3B2E] bg-[#1B3B2E]"
                                  : "border-[#9CA3AF] bg-white"
                              }`}
                            >
                              {isSelected && (
                                <span className="h-2 w-2 rounded-full bg-white" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <LatexText
                                text={opt.text}
                                prefix={
                                  <span className="font-bold">
                                    {opt.label}.{" "}
                                  </span>
                                }
                              />
                            </div>
                          </button>
                        );
                      })}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setConfirmOpen(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1B3B2E] text-[15px] font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            Nộp bài thi
          </button>
        </div>

        {/* Sticky Question Navigator Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-28 rounded-2xl border border-[#E2E8E4] bg-white p-4">
            <h2 className="text-sm font-extrabold text-[#111827]">
              Danh sách câu hỏi
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Đã chọn {answeredCount}/{questions.length} câu
            </p>
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {questions.map((q, idx) => {
                const done = isQuestionAnswered(q);
                return (
                  <a
                    key={`${q.number}-${idx}`}
                    href={`#exam-q-${idx + 1}`}
                    className={`flex h-8 items-center justify-center rounded-lg border text-xs font-bold transition ${
                      done
                        ? "border-[#1B3B2E] bg-[#EDF6ED] text-[#1B3B2E]"
                        : "border-[#E2E8E4] bg-white text-[#6B7280] hover:border-[#1B3B2E]"
                    }`}
                  >
                    {idx + 1}
                  </a>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Submit Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Xác nhận nộp bài"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Làm tiếp
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitExam(false, SUBMIT_REASON_MANUAL)}
              className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
            >
              Nộp bài
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[#374151]">
          {unansweredCount > 0
            ? `Bạn đã chọn ${answeredCount}/${questions.length} câu (còn ${unansweredCount} câu chưa chọn). Lưu ý: Mỗi học sinh chỉ được làm 1 lần duy nhất. Bạn có chắc chắn muốn nộp bài?`
            : `Bạn đã hoàn thành ${answeredCount}/${questions.length} câu. Lưu ý: Mỗi học sinh chỉ được làm 1 lần duy nhất. Xác nhận nộp bài ngay?`}
        </p>
      </Modal>

      {/* Back Attempt Warning Modal */}
      <Modal
        open={backWarningOpen}
        dismissible={false}
        title="Cảnh báo rời khỏi bài thi"
        footer={
          <button
            type="button"
            onClick={() => setBackWarningOpen(false)}
            className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23]"
          >
            Tiếp tục làm bài
          </button>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
          <p className="text-sm leading-relaxed text-[#374151]">
            Bạn không được phép quay lại trang trước trong khi đang làm bài thi.
            Vui lòng tiếp tục làm bài hoặc nhấn &quot;Nộp bài&quot; khi đã hoàn
            thành.
          </p>
        </div>
      </Modal>
    </div>
  );
}
