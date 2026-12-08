"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Loader2,
  Lock,
  Maximize2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LatexText } from "@/components/ui/LatexText";
import { Modal } from "@/components/ui/Modal";
import type { AssignmentModel } from "@/lib/models/domain";
import {
  type AssignmentExamConfig,
  type ExamQuestion,
  SUBMIT_REASON_LEFT_SCREEN,
  SUBMIT_REASON_TIMEOUT,
  computeExamDeadlineFrom,
  generateAttemptEssays,
  generateAttemptQuestions,
  getEffectiveEssayCount,
  getExamWindowStatusAt,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import {
  type ExamAttemptDraft,
  finalizeAndSubmitExam,
  loadExamDraft,
  saveExamDraft,
} from "@/lib/services/exam-draft";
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
  const [activeDisplayNumber, setActiveDisplayNumber] = useState<number>(1);
  const [focusViolations, setFocusViolations] = useState<number>(0);

  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [confirmNextOpen, setConfirmNextOpen] = useState(false);
  const [violationModalMsg, setViolationModalMsg] = useState<string | null>(
    null
  );

  const startedAtRef = useRef<Date>(new Date());
  const deadlineRef = useRef<Date>(new Date());
  const hasSubmittedRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const answersRef = useRef(answers);
  const tfAnswersRef = useRef(trueFalseAnswers);
  const questionsRef = useRef(questions);
  const assignmentRef = useRef(assignment);
  const configRef = useRef(examConfig);
  const violationsRef = useRef(focusViolations);
  const lastViolationTsRef = useRef(0);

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
  useEffect(() => {
    configRef.current = examConfig;
  }, [examConfig]);
  useEffect(() => {
    violationsRef.current = focusViolations;
  }, [focusViolations]);

  const buildCurrentDraft = useCallback(
    (step: ExamAttemptDraft["step"]): ExamAttemptDraft | null => {
      const curAssignment = assignmentRef.current;
      const curConfig = configRef.current;
      if (!profile || !curAssignment || !curConfig) return null;

      const existingDraft = loadExamDraft(curAssignment.id, profile.id);
      const curQuestions = questionsRef.current;

      const selectedEssays =
        existingDraft?.selectedEssayNumbers &&
          existingDraft.selectedEssayNumbers.length > 0
          ? existingDraft.selectedEssayNumbers
            .map((n) =>
              curConfig.essayQuestions.find((eq) => eq.number === n)
            )
            .filter((eq): eq is NonNullable<typeof eq> => Boolean(eq))
          : generateAttemptEssays(curConfig);

      const defaultEssays = selectedEssays.map((eq) => {
        const prev = existingDraft?.essayAnswers.find(
          (e) => e.questionNumber === eq.number
        );
        return (
          prev ?? {
            questionNumber: eq.number,
            imageUrl: null,
            storagePath: null,
            storageProvider: null,
            fileName: null,
            fileSizeBytes: null,
            uploadStatus: "idle" as const,
            uploadError: null,
            ocrText: "",
            ocrConfidence: null,
            ocrStatus: "waiting" as const,
            ocrWarning: null,
            ocrHighlightSnippet: null,
            studentEditedOcr: false,
          }
        );
      });

      return {
        assignmentId: curAssignment.id,
        studentId: profile.id,
        step,
        startedAtIso: startedAtRef.current.toISOString(),
        deadlineIso: deadlineRef.current.toISOString(),
        selectedQuestionNumbers: curQuestions.map((q) => q.number),
        selectedEssayNumbers: selectedEssays.map((eq) => eq.number),
        answers: { ...answersRef.current },
        trueFalseAnswers: Object.fromEntries(
          Object.entries(tfAnswersRef.current).map(([k, v]) => [k, { ...v }])
        ),
        focusViolations: violationsRef.current,
        objectiveSavedAtIso:
          step !== "objective" ? new Date().toISOString() : null,
        vivaRecords: existingDraft?.vivaRecords ?? [],
        vivaCompleted: existingDraft?.vivaCompleted ?? false,
        vivaUnderstandingPct: existingDraft?.vivaUnderstandingPct ?? null,
        vivaAiSummary: existingDraft?.vivaAiSummary ?? null,
        essayAnswers: defaultEssays,
        updatedAtIso: new Date().toISOString(),
      };
    },
    [profile]
  );

  // Tự động lưu bản nháp khi thí sinh chọn đáp án
  useEffect(() => {
    if (!sessionReady || isLoading) return;
    const draft = buildCurrentDraft("objective");
    if (draft) saveExamDraft(draft);
  }, [answers, trueFalseAnswers, focusViolations, sessionReady, isLoading, buildCurrentDraft]);

  const forceAutoSubmit = useCallback(
    async (reason: string) => {
      if (isSubmittingRef.current || hasSubmittedRef.current || !profile) return;
      const curAssignment = assignmentRef.current;
      const curConfig = configRef.current;
      if (!curAssignment || !curConfig) return;

      isSubmittingRef.current = true;
      setIsTransitioning(true);
      setConfirmNextOpen(false);

      const draft = buildCurrentDraft("objective");
      if (!draft) {
        isSubmittingRef.current = false;
        setIsTransitioning(false);
        return;
      }

      try {
        await finalizeAndSubmitExam({
          assignmentId: curAssignment.id,
          assignmentTitle: curAssignment.title,
          studentId: profile.id,
          studentName: profile.fullName,
          maxScore: curAssignment.maxScore,
          examConfig: curConfig,
          attemptQuestions: questionsRef.current,
          draft,
          autoSubmitted: true,
          submitReason: reason,
        });
        hasSubmittedRef.current = true;
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen();
          }
        } catch {
          // Ignore
        }
        toast.showError(
          reason === SUBMIT_REASON_LEFT_SCREEN
            ? "Đã vượt quá số lần vi phạm Thi Tập trung — hệ thống đã tự động nộp bài."
            : "Đã hết thời gian làm bài — hệ thống đã tự động nộp bài."
        );
        router.replace(
          `/sv/lop/${classId}/bai-tap/${curAssignment.id}/ket-qua`
        );
      } catch (error) {
        isSubmittingRef.current = false;
        setIsTransitioning(false);
        toast.showError(`Không thể tự động nộp bài: ${extractErrorMessage(error)}`);
      }
    },
    [buildCurrentDraft, classId, profile, router, toast]
  );

  const handleProceedToNextStep = useCallback(async () => {
    if (isTransitioning || !profile || !assignment || !examConfig) return;
    setIsTransitioning(true);
    setConfirmNextOpen(false);

    try {
      if (examConfig.vivaEnabled) {
        const draft = buildCurrentDraft("viva");
        if (draft) saveExamDraft(draft);
        router.replace(
          `/sv/lop/${classId}/bai-tap/${assignment.id}/van-dap`
        );
        return;
      }

      if (getEffectiveEssayCount(examConfig) > 0) {
        const draft = buildCurrentDraft("essay");
        if (draft) {
          draft.vivaCompleted = true;
          saveExamDraft(draft);
        }
        router.replace(
          `/sv/lop/${classId}/bai-tap/${assignment.id}/tu-luan`
        );
        return;
      }

      // Đề không bật Vấn đáp & không có Tự luận -> nộp trực tiếp
      const draft = buildCurrentDraft("objective");
      if (!draft) return;
      draft.vivaCompleted = true;
      await finalizeAndSubmitExam({
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        studentId: profile.id,
        studentName: profile.fullName,
        maxScore: assignment.maxScore,
        examConfig,
        attemptQuestions: questionsRef.current,
        draft,
      });
      hasSubmittedRef.current = true;
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
      toast.showSuccess("Đã nộp toàn bộ bài thi thành công!");
      router.replace(`/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`);
    } catch (error) {
      setIsTransitioning(false);
      toast.showError(extractErrorMessage(error));
    }
  }, [assignment, buildCurrentDraft, classId, examConfig, isTransitioning, profile, router, toast]);

  // Tải đề thi & khôi phục bản nháp nếu đang làm dở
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

        const existingDraft = loadExamDraft(a.id, profile.id);
        if (existingDraft && existingDraft.step === "viva") {
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/van-dap`);
          return;
        }
        if (existingDraft && existingDraft.step === "essay") {
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/tu-luan`);
          return;
        }

        let resolvedQs: ExamQuestion[] = [];
        if (existingDraft && existingDraft.selectedQuestionNumbers.length > 0) {
          const byNum = new Map(cfg.questions.map((q) => [q.number, q]));
          resolvedQs = existingDraft.selectedQuestionNumbers
            .map((n) => byNum.get(n))
            .filter((q): q is ExamQuestion => Boolean(q));
        }
        if (resolvedQs.length === 0) {
          resolvedQs = generateAttemptQuestions(cfg);
        }

        if (resolvedQs.length === 0 && cfg.essayQuestions.length === 0) {
          toast.showError("Kíp thi chưa có câu hỏi nào.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }

        // Nếu đề chỉ có tự luận không có TN/ĐS
        if (resolvedQs.length === 0 && getEffectiveEssayCount(cfg) > 0) {
          const pickedEssays = generateAttemptEssays(cfg);
          const now = new Date();
          const deadline = computeExamDeadlineFrom(cfg, now);
          startedAtRef.current = now;
          deadlineRef.current = deadline;
          setAssignment(a);
          setExamConfig(cfg);
          const draft: ExamAttemptDraft = {
            assignmentId: a.id,
            studentId: profile.id,
            step: "essay",
            startedAtIso: now.toISOString(),
            deadlineIso: deadline.toISOString(),
            selectedQuestionNumbers: [],
            selectedEssayNumbers: pickedEssays.map((eq) => eq.number),
            answers: {},
            trueFalseAnswers: {},
            focusViolations: 0,
            vivaRecords: [],
            vivaCompleted: true,
            essayAnswers: pickedEssays.map((eq) => ({
              questionNumber: eq.number,
              imageUrl: null,
              storagePath: null,
              storageProvider: null,
              fileName: null,
              fileSizeBytes: null,
              uploadStatus: "idle",
              uploadError: null,
              ocrText: "",
              ocrConfidence: null,
              ocrStatus: "waiting",
              ocrWarning: null,
              ocrHighlightSnippet: null,
              studentEditedOcr: false,
            })),
            updatedAtIso: now.toISOString(),
          };
          saveExamDraft(draft);
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/tu-luan`);
          return;
        }

        if (existingDraft) {
          startedAtRef.current = new Date(existingDraft.startedAtIso);
          deadlineRef.current = new Date(existingDraft.deadlineIso);
          setAnswers(existingDraft.answers ?? {});
          setTrueFalseAnswers(existingDraft.trueFalseAnswers ?? {});
          setFocusViolations(existingDraft.focusViolations ?? 0);
          const left = Math.max(
            0,
            Math.floor((deadlineRef.current.getTime() - Date.now()) / 1000)
          );
          setRemainingSeconds(left);
          setSessionReady(true);
        } else if (Boolean(document.fullscreenElement)) {
          const now = new Date();
          const deadline = computeExamDeadlineFrom(cfg, now);
          startedAtRef.current = now;
          deadlineRef.current = deadline;
          setRemainingSeconds(
            Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000))
          );
          setSessionReady(true);
        }

        setAssignment(a);
        setExamConfig(cfg);
        setQuestions(resolvedQs);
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

  // Đồng hồ đếm ngược
  useEffect(() => {
    if (isLoading || !sessionReady || hasSubmittedRef.current) return;
    if (remainingSeconds <= 0) {
      void forceAutoSubmit(SUBMIT_REASON_TIMEOUT);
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
        void forceAutoSubmit(SUBMIT_REASON_TIMEOUT);
      } else {
        setRemainingSeconds(left);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [isLoading, sessionReady, remainingSeconds, forceAutoSubmit]);

  // Giám sát Thi Tập trung (0/3 vi phạm)
  useEffect(() => {
    if (isLoading || !sessionReady || !examConfig) return;
    const maxV = examConfig.maxFocusViolations || 3;

    const recordViolation = (reasonLabel: string) => {
      if (hasSubmittedRef.current || isSubmittingRef.current) return;
      const now = Date.now();
      if (now - lastViolationTsRef.current < 1500) return;
      lastViolationTsRef.current = now;

      const next = violationsRef.current + 1;
      violationsRef.current = next;
      setFocusViolations(next);

      if (next >= maxV) {
        void forceAutoSubmit(SUBMIT_REASON_LEFT_SCREEN);
      } else {
        setViolationModalMsg(
          `Hệ thống phát hiện bạn vừa ${reasonLabel} (Vi phạm ${next}/${maxV}). Nếu chạm mốc ${maxV}/${maxV}, bài thi sẽ tự động nộp và ghi nhận vào báo cáo gửi Giảng viên.`
        );
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        recordViolation("chuyển tab hoặc ẩn trình duyệt");
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasSubmittedRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isLoading, sessionReady, examConfig, forceAutoSubmit]);

  const startSession = async (withFullscreen: boolean) => {
    if (!examConfig) return;
    setFullscreenError(null);
    if (withFullscreen) {
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        setFullscreenError(
          "Trình duyệt không cho phép bật toàn màn hình tự động. Bạn vẫn có thể bấm 'Vào làm bài (Thi Tập trung)' bên dưới."
        );
        return;
      }
    }
    const now = new Date();
    const deadline = computeExamDeadlineFrom(examConfig, now);
    startedAtRef.current = now;
    deadlineRef.current = deadline;
    setRemainingSeconds(
      Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000))
    );
    setSessionReady(true);
  };

  // Tách Phần I (Trắc nghiệm) và Phần II (Đúng / Sai) theo đúng thiết kế
  const { scEntries, tfEntries } = useMemo(() => {
    const sc: Array<{ q: ExamQuestion; displayNumber: number }> = [];
    const tf: Array<{ q: ExamQuestion; displayNumber: number }> = [];
    questions.forEach((q, idx) => {
      const entry = { q, displayNumber: idx + 1 };
      if (isTrueFalseQuestion(q)) tf.push(entry);
      else sc.push(entry);
    });
    return { scEntries: sc, tfEntries: tf };
  }, [questions]);

  const isQuestionAnswered = useCallback(
    (q: ExamQuestion) => {
      if (isTrueFalseQuestion(q)) {
        const tf = trueFalseAnswers[String(q.number)];
        return Boolean(tf && Object.keys(tf).length === q.options.length && q.options.length > 0);
      }
      return Boolean(answers[String(q.number)]);
    },
    [answers, trueFalseAnswers]
  );

  const isQuestionPartiallyAnswered = useCallback(
    (q: ExamQuestion) => {
      if (!isTrueFalseQuestion(q)) return false;
      const tf = trueFalseAnswers[String(q.number)];
      const count = tf ? Object.keys(tf).length : 0;
      return count > 0 && count < q.options.length;
    },
    [trueFalseAnswers]
  );

  const scAnswered = scEntries.filter(({ q }) => isQuestionAnswered(q)).length;
  const tfAnswered = tfEntries.filter(({ q }) => isQuestionAnswered(q)).length;
  const answeredCount = scAnswered + tfAnswered;
  const essayCount = examConfig ? getEffectiveEssayCount(examConfig) : 0;
  const totalExamQuestions = questions.length + essayCount;
  const maxViolations = examConfig?.maxFocusViolations ?? 3;

  const scrollToQuestion = (displayNum: number) => {
    setActiveDisplayNumber(displayNum);
    const el = document.getElementById(`exam-q-${displayNum}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  if (isLoading || !assignment || !examConfig) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F7F8F7] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">Đang chuẩn bị đề thi...</p>
      </div>
    );
  }

  if (isTransitioning && examConfig.vivaEnabled) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F7F5] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">AI đang phân tích bài làm</p>
      </div>
    );
  }

  if (!sessionReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7F1] p-6">
        <div className="w-full max-w-[520px] rounded-[22px] border border-[#E2E8E4] bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EDF6ED] text-[#1B3B2E]">
            <Maximize2 className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-[#111827]">
            Sẵn sàng vào kíp thi Tập trung
          </h1>
          <p className="mt-1 text-sm font-bold text-[#1B3B2E]">
            {assignment.title}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-[#E2E8E4] bg-[#F9FAF9] p-3 text-xs">
            <div>
              <p className="font-extrabold text-[#1B3B2E]">Bước 1</p>
              <p className="mt-0.5 text-[#6B7280]">
                {scEntries.length} TN & {tfEntries.length} Đ/S
              </p>
            </div>
            <div className="border-x border-[#E2E8E4]">
              <p className="font-extrabold text-[#1B3B2E]">Bước 2</p>
              <p className="mt-0.5 text-[#6B7280]">
                Vấn đáp AI ({questions.length} câu)
              </p>
            </div>
            <div>
              <p className="font-extrabold text-[#1B3B2E]">Bước 3</p>
              <p className="mt-0.5 text-[#6B7280]">
                {essayCount > 0 ? `${essayCount} Tự luận OCR` : "Chấm điểm"}
              </p>
            </div>
          </div>

          <p className="mt-3.5 text-sm leading-relaxed text-[#6B7280]">
            Hệ thống kích hoạt giám sát{" "}
            <strong className="text-[#111827]">
              Thi Tập trung (0/{maxViolations} vi phạm)
            </strong>
            . Nếu bạn chuyển tab hoặc rời màn hình quá {maxViolations} lần, bài
            thi sẽ tự động nộp và ghi nhận vào hồ sơ chấm điểm của Giảng viên.
          </p>

          {fullscreenError && (
            <div className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              {fullscreenError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void startSession(true)}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23]"
          >
            <Maximize2 className="h-4 w-4" />
            Bật toàn màn hình & Bắt đầu làm bài
          </button>

          <button
            type="button"
            onClick={() => void startSession(false)}
            className="mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#E2E8E4] bg-white text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
          >
            Vào làm bài trực tiếp (Thi Tập trung)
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
  const unansweredObjective = questions.length - answeredCount;
  const nextStepLabel = examConfig.vivaEnabled
    ? "Hoàn thành"
    : essayCount > 0
      ? `Chuyển sang Phần III · Tự luận (${essayCount} câu)`
      : "Nộp toàn bộ bài thi";

  return (
    <div className="min-h-screen bg-[#F5F7F5] pb-16">
      {/* Clean Sticky Exam Topbar */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8E4] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#1B3B2E] font-serif text-lg font-extrabold text-white">
              m
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold text-[#111827] sm:text-base">
                {assignment.title}
              </h1>
              <p className="truncate text-xs text-[#6B7280]">
                Bước 1/3 · Trắc nghiệm
                {essayCount > 0 ? ` và ${essayCount} câu Tự luận` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${focusViolations === 0
                ? "border-[#FDE68A] bg-[#FEFCE8] text-[#92400E]"
                : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                }`}
            >
              {focusViolations === 0 ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              Thi Tập trung ({focusViolations}/{maxViolations})
            </span>

            <div
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-mono text-sm font-extrabold tabular-nums ${isUrgent
                ? "bg-[#B91C1C] text-white"
                : "bg-[#1B3B2E] text-white"
                }`}
            >
              <Clock className="h-4 w-4 text-[#D4F077]" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main 2-Column Workspace (Matches Mockup 1) */}
      <div className="mx-auto mt-6 grid max-w-[1220px] gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_320px]">
        {/* Left: Sections & Question Cards */}
        <div className="space-y-6">
          {/* Phần I · Trắc nghiệm khách quan */}
          {scEntries.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C8DEC1] bg-[#EDF6ED] px-5 py-3.5">
                <h2 className="text-[15px] font-extrabold text-[#1B3B2E]">
                  Phần I · Trắc nghiệm khách quan (Câu{" "}
                  {scEntries[0].displayNumber} – Câu{" "}
                  {scEntries[scEntries.length - 1].displayNumber})
                </h2>
                <span className="rounded-lg border border-[#B7D8BA] bg-white/80 px-3 py-1 text-xs font-bold text-[#1B3B2E]">
                  Đã làm {scAnswered}/{scEntries.length} câu
                </span>
              </div>

              {scEntries.map(({ q, displayNumber }) => {
                const picked = answers[String(q.number)];
                const isActive = activeDisplayNumber === displayNumber;
                return (
                  <article
                    key={`${q.number}-${displayNumber}`}
                    id={`exam-q-${displayNumber}`}
                    onClick={() => setActiveDisplayNumber(displayNumber)}
                    className={`scroll-mt-24 rounded-2xl border bg-white p-5 transition sm:p-6 ${isActive
                      ? "border-[#9FBFA5] shadow-[0_2px_10px_rgba(27,59,46,0.06)]"
                      : "border-[#E2E8E4]"
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11.5px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        CÂU {displayNumber}
                      </p>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${picked
                          ? "border border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
                          : "bg-[#F3F4F6] text-[#6B7280]"
                          }`}
                      >
                        {picked ? `Đã chọn ${picked}` : "Chưa chọn"}
                      </span>
                    </div>

                    <div className="mt-3 text-[15.5px] font-normal leading-relaxed text-[#111827]">
                      <LatexText text={q.question} />
                    </div>

                    {/* 2x2 Options Grid */}
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {q.options.map((opt) => {
                        const isSelected = picked === opt.label;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            disabled={isTransitioning}
                            onClick={() => {
                              setActiveDisplayNumber(displayNumber);
                              setAnswers((prev) => ({
                                ...prev,
                                [String(q.number)]: opt.label,
                              }));
                            }}
                            className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition ${isSelected
                              ? "border-[1.8px] border-[#1B3B2E] bg-[#EDF6ED] font-semibold text-[#111827]"
                              : "border-[#E2E8E4] bg-white text-[#111827] hover:border-[#9FB0A2] hover:bg-[#FAFBF9]"
                              }`}
                          >
                            <span
                              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold transition ${isSelected
                                ? "bg-[#1B3B2E] text-white"
                                : "bg-[#F3F4F6] text-[#374151]"
                                }`}
                            >
                              {opt.label}
                            </span>
                            <div className="min-w-0 flex-1 leading-snug">
                              <LatexText text={opt.text} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Phần II · Đúng / Sai */}
          {tfEntries.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C8DEC1] bg-[#EDF6ED] px-5 py-3.5">
                <h2 className="text-[15px] font-extrabold text-[#1B3B2E]">
                  Phần II · Câu hỏi Đúng / Sai (Câu{" "}
                  {tfEntries[0].displayNumber} – Câu{" "}
                  {tfEntries[tfEntries.length - 1].displayNumber})
                </h2>
                <span className="rounded-lg border border-[#B7D8BA] bg-white/80 px-3 py-1 text-xs font-bold text-[#1B3B2E]">
                  Đã làm {tfAnswered}/{tfEntries.length} câu
                </span>
              </div>

              {tfEntries.map(({ q, displayNumber }) => {
                const tfMap = trueFalseAnswers[String(q.number)] ?? {};
                const pickedCount = Object.keys(tfMap).length;
                const allPicked =
                  pickedCount === q.options.length && q.options.length > 0;
                const isActive = activeDisplayNumber === displayNumber;

                return (
                  <article
                    key={`${q.number}-${displayNumber}`}
                    id={`exam-q-${displayNumber}`}
                    onClick={() => setActiveDisplayNumber(displayNumber)}
                    className={`scroll-mt-24 rounded-2xl border bg-white p-5 transition sm:p-6 ${isActive
                      ? "border-[#9FBFA5] shadow-[0_2px_10px_rgba(27,59,46,0.06)]"
                      : "border-[#E2E8E4]"
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11.5px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        CÂU {displayNumber}
                      </p>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${allPicked
                          ? "border border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
                          : pickedCount > 0
                            ? "border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                            : "bg-[#F3F4F6] text-[#6B7280]"
                          }`}
                      >
                        {pickedCount > 0
                          ? `Đã chọn ${pickedCount}/${q.options.length} ý`
                          : "Chưa chọn"}
                      </span>
                    </div>

                    <div className="mt-3 text-[15.5px] font-normal leading-relaxed text-[#111827]">
                      <LatexText text={q.question} />
                    </div>

                    <div className="mt-4 space-y-2.5">
                      {q.options.map((opt) => {
                        const labelKey = opt.label.toUpperCase();
                        const val = tfMap[labelKey];
                        const pickTf = (boolVal: boolean) => {
                          if (isTransitioning) return;
                          setActiveDisplayNumber(displayNumber);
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
                            className={`flex flex-col gap-2.5 rounded-xl border px-4 py-3 sm:flex-row sm:items-center ${typeof val === "boolean"
                              ? "border-[#C8DEC1] bg-[#F7FBF7]"
                              : "border-[#E5E7EB] bg-[#FAFBF9]"
                              }`}
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-sm text-[#111827]">
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EDF6ED] text-xs font-extrabold text-[#1B3B2E]">
                                {opt.label}
                              </span>
                              <div className="min-w-0 flex-1 pt-0.5 leading-snug">
                                <LatexText text={opt.text} />
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => pickTf(true)}
                                className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${val === true
                                  ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
                                  : "border-[#E2E8E4] bg-white text-[#374151] hover:border-[#1B3B2E]"
                                  }`}
                              >
                                Đúng
                              </button>
                              <button
                                type="button"
                                onClick={() => pickTf(false)}
                                className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${val === false
                                  ? "border-[#DC2626] bg-[#DC2626] text-white"
                                  : "border-[#E2E8E4] bg-white text-[#374151] hover:border-[#DC2626]"
                                  }`}
                              >
                                Sai
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Mobile Bottom Action Button */}
          <div className="lg:hidden">
            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => setConfirmNextOpen(true)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-extrabold text-white transition hover:bg-[#142D23] disabled:opacity-60"
            >
              {isTransitioning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{nextStepLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Sticky 3-Part Question Navigator (Matches Mockup 1) */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-[#E2E8E4] bg-white p-5 shadow-[0_1px_3px_rgba(16,24,40,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold text-[#111827]">
                Tổng quan ({totalExamQuestions} câu)
              </h2>
              <span className="shrink-0 rounded-lg border border-[#C8DEC1] bg-[#EDF6ED] px-2.5 py-1 text-xs font-bold text-[#15803D]">
                {answeredCount} / {questions.length} đã xong
              </span>
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Group 1: Trắc nghiệm */}
              {scEntries.length > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#FAFBF9] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#111827]">
                      Phần I · Trắc nghiệm ({scEntries[0].displayNumber}–
                      {scEntries[scEntries.length - 1].displayNumber})
                    </span>
                    <span
                      className={`font-extrabold ${scAnswered === scEntries.length
                        ? "text-[#15803D]"
                        : "text-[#B45309]"
                        }`}
                    >
                      {scAnswered}/{scEntries.length}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {scEntries.map(({ q, displayNumber }) => {
                      const done = isQuestionAnswered(q);
                      const isActive = activeDisplayNumber === displayNumber;
                      return (
                        <button
                          key={displayNumber}
                          type="button"
                          onClick={() => scrollToQuestion(displayNumber)}
                          className={`flex h-9 items-center justify-center rounded-lg border text-xs font-extrabold transition ${isActive
                            ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
                            : done
                              ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#1B3B2E]"
                              : "border-[#E2E8E4] bg-white text-[#4B5563] hover:border-[#1B3B2E]"
                            }`}
                        >
                          {displayNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group 2: Đúng / Sai */}
              {tfEntries.length > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#FAFBF9] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#111827]">
                      Phần II · Đúng / Sai ({tfEntries[0].displayNumber}–
                      {tfEntries[tfEntries.length - 1].displayNumber})
                    </span>
                    <span
                      className={`font-extrabold ${tfAnswered === tfEntries.length
                        ? "text-[#15803D]"
                        : "text-[#D97706]"
                        }`}
                    >
                      {tfAnswered}/{tfEntries.length}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {tfEntries.map(({ q, displayNumber }) => {
                      const done = isQuestionAnswered(q);
                      const partial = isQuestionPartiallyAnswered(q);
                      const isActive = activeDisplayNumber === displayNumber;
                      return (
                        <button
                          key={displayNumber}
                          type="button"
                          onClick={() => scrollToQuestion(displayNumber)}
                          className={`flex h-9 items-center justify-center rounded-lg border text-xs font-extrabold transition ${isActive
                            ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
                            : done
                              ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#1B3B2E]"
                              : partial
                                ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
                                : "border-[#E2E8E4] bg-white text-[#4B5563] hover:border-[#1B3B2E]"
                            }`}
                        >
                          {displayNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group 3: Tự luận (Đang khóa trước Vấn đáp AI) */}
              {essayCount > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8] p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#374151]">
                      Phần III · Tự luận ({questions.length + 1}–
                      {totalExamQuestions})
                    </span>
                    <span className="rounded-md border border-[#E2E8E4] bg-white px-2 py-0.5 text-[11px] font-bold text-[#6B7280]">
                      Đang khóa
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {Array.from({ length: essayCount }).map((_, i) => (
                      <div
                        key={i}
                        className="flex h-9 items-center justify-center gap-1 rounded-lg border border-dashed border-[#D1D5DB] bg-[#F3F4F6] text-xs font-bold text-[#9CA3AF]"
                      >
                        <Lock className="h-3 w-3" />
                        <span>{questions.length + i + 1}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#6B7280]">
                    {essayCount} câu Tự luận sẽ mở khóa ngay sau khi bạn hoàn
                    thành bước{" "}
                    <strong className="text-[#111827]">Vấn đáp AI</strong>.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => setConfirmNextOpen(true)}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-extrabold text-white transition hover:bg-[#142D23] disabled:opacity-60"
            >
              {isTransitioning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{nextStepLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Confirm Transition to Step 2 Modal */}
      <Modal
        open={confirmNextOpen}
        onClose={() => setConfirmNextOpen(false)}
        title={
          examConfig.vivaEnabled
            ? "Xác nhận hoàn thành"
            : "Xác nhận chuyển bước tiếp theo"
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmNextOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Kiểm tra lại
            </button>
            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => void handleProceedToNextStep()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
            >
              {isTransitioning && <Loader2 className="h-4 w-4 animate-spin" />}
              {nextStepLabel}
            </button>
          </>
        }
      >
        <div className="space-y-2.5 text-sm leading-relaxed text-[#374151]">
          <p>
            Bạn đã hoàn thành{" "}
            <strong className="text-[#1B3B2E]">
              {answeredCount}/{questions.length} câu
            </strong>{" "}
            Phần I & II
            {unansweredObjective > 0
              ? ` (còn ${unansweredObjective} câu chưa hoàn tất).`
              : "."}
          </p>
          {examConfig.vivaEnabled && (
            <p className="rounded-xl border border-[#C8DEC1] bg-[#EDF6ED] p-3 text-xs text-[#1B3B2E]">
              Sau khi chuyển sang <strong>Vấn đáp AI</strong>, đáp án Phần I &
              II sẽ được khóa để hệ thống tạo bài kiểm tra gồm 2 phần (
              {questions.length} câu: câu làm đúng được hỏi lại/thay số, câu làm
              sai chuyển sang tự luận)
              {essayCount > 0
                ? `, sau đó mở khóa ngay ${essayCount} câu Tự luận viết tay.`
                : "."}
            </p>
          )}
        </div>
      </Modal>

      {/* Focus Violation Warning Modal */}
      <Modal
        open={Boolean(violationModalMsg)}
        dismissible={false}
        title="Cảnh báo chế độ Thi Tập trung"
        footer={
          <button
            type="button"
            onClick={() => setViolationModalMsg(null)}
            className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23]"
          >
            Đã hiểu & Tiếp tục làm bài
          </button>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
          <p className="text-sm leading-relaxed text-[#374151]">
            {violationModalMsg}
          </p>
        </div>
      </Modal>
    </div>
  );
}
