"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LatexText } from "@/components/ui/LatexText";
import { Modal } from "@/components/ui/Modal";
import {
  HandwrittenEssayUploader,
  createInitialEssayItem,
  uploadMultipleImagesAndRunOcr,
} from "@/components/exam/HandwrittenEssayUploader";
import type { AssignmentModel, SubmissionModel } from "@/lib/models/domain";
import type { InterviewQuestionRecord } from "@/lib/models/interview";
import {
  type AssignmentExamConfig,
  type EssaySubmissionItem,
  type ExamQuestion,
  type VivaExamItem,
  SUBMIT_REASON_LEFT_SCREEN,
  SUBMIT_REASON_TIMEOUT,
  getEffectiveEssayCount,
  getEssayItemImages,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { interviewAnswersService } from "@/lib/services/interview-answers";
import { essayStorageService } from "@/lib/services/essay-storage";
import {
  type ExamAttemptDraft,
  finalizeAndSubmitExam,
  loadExamDraft,
  saveExamDraft,
} from "@/lib/services/exam-draft";
import { extractErrorMessage, formatCountdown } from "@/lib/utils/format";

export default function StudentExamInterviewPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const router = useRouter();
  const { profile } = useAuth();
  const toast = useToast();

  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [examConfig, setExamConfig] = useState<AssignmentExamConfig | null>(
    null
  );
  const [attemptQuestions, setAttemptQuestions] = useState<ExamQuestion[]>([]);
  const [legacySubmission, setLegacySubmission] =
    useState<SubmissionModel | null>(null);
  const [draft, setDraft] = useState<ExamAttemptDraft | null>(null);

  const [vivaItems, setVivaItems] = useState<VivaExamItem[]>([]);
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [tfAnswers, setTfAnswers] = useState<
    Record<string, Record<string, boolean>>
  >({});
  /** Các câu làm sai ở Bước 1 -> làm tự luận viết tay nhiều ảnh + OCR giống Phần III */
  const [essaySubmissions, setEssaySubmissions] = useState<
    Record<string, EssaySubmissionItem>
  >({});
  const [editingMap, setEditingMap] = useState<Record<number, boolean>>({});
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const [activeNumber, setActiveNumber] = useState<number>(1);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [focusViolations, setFocusViolations] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isFinishing, setIsFinishing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [violationModalMsg, setViolationModalMsg] = useState<string | null>(
    null
  );

  const completedRef = useRef(false);
  const isAutoSubmittingRef = useRef(false);
  const lastViolationTsRef = useRef(0);
  const filePickerGraceUntilRef = useRef(0);
  const violationsRef = useRef(0);
  const draftRef = useRef<ExamAttemptDraft | null>(null);
  const itemsRef = useRef<VivaExamItem[]>([]);
  const mcRef = useRef(mcAnswers);
  const tfRef = useRef(tfAnswers);
  const essaySubsRef = useRef(essaySubmissions);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    itemsRef.current = vivaItems;
  }, [vivaItems]);
  useEffect(() => {
    mcRef.current = mcAnswers;
  }, [mcAnswers]);
  useEffect(() => {
    tfRef.current = tfAnswers;
  }, [tfAnswers]);
  useEffect(() => {
    essaySubsRef.current = essaySubmissions;
  }, [essaySubmissions]);
  useEffect(() => {
    violationsRef.current = focusViolations;
  }, [focusViolations]);

  const persistVivaDraft = useCallback(
    (overrides?: Partial<ExamAttemptDraft>): ExamAttemptDraft | null => {
      const cur = draftRef.current;
      if (!cur) return null;
      const updated: ExamAttemptDraft = {
        ...cur,
        step: "viva",
        focusViolations: violationsRef.current,
        vivaExamItems: itemsRef.current,
        vivaMcAnswers: { ...mcRef.current },
        vivaTfAnswers: Object.fromEntries(
          Object.entries(tfRef.current).map(([k, v]) => [k, { ...v }])
        ),
        vivaEssaySubmissions: { ...essaySubsRef.current },
        ...overrides,
        updatedAtIso: new Date().toISOString(),
      };
      saveExamDraft(updated);
      setDraft(updated);
      draftRef.current = updated;
      return updated;
    },
    []
  );

  // Tự động lưu bản nháp khi thí sinh thao tác (không ghi đè khi đã bấm hoàn thành sang Phần III)
  useEffect(() => {
    if (
      isLoading ||
      !draftRef.current ||
      vivaItems.length === 0 ||
      completedRef.current
    ) {
      return;
    }
    persistVivaDraft();
  }, [
    mcAnswers,
    tfAnswers,
    essaySubmissions,
    focusViolations,
    isLoading,
    vivaItems.length,
    persistVivaDraft,
  ]);

  const updateVivaEssayItem = useCallback(
    (
      itemNumber: number,
      updater: (prev: EssaySubmissionItem) => EssaySubmissionItem
    ) => {
      const key = String(itemNumber);
      setEssaySubmissions((prev) => {
        const current = prev[key] ?? createInitialEssayItem(itemNumber);
        const nextItem = updater(current);
        const nextMap = { ...prev, [key]: nextItem };
        essaySubsRef.current = nextMap;
        return nextMap;
      });
    },
    []
  );

  // Tải đề Vấn đáp AI 2 phần (Phần I: Câu đúng thay số | Phần II: Câu sai làm tự luận viết tay giống Phần III)
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!profile || !assignmentId) return;
      try {
        const [a, existingSub] = await Promise.all([
          assignmentsService.getById(assignmentId),
          submissionsService.getByAssignmentAndStudent({
            assignmentId,
            studentId: profile.id,
          }),
        ]);
        if (!active) return;

        if (!a) {
          toast.showError("Không tìm thấy kíp thi.");
          router.replace(`/sv/lop/${classId}`);
          return;
        }

        const cfg = parseAssignmentExamConfig(a);
        const existingDraft = loadExamDraft(a.id, profile.id);

        if (existingSub) {
          const quiz = resolveQuizDataFromSubmission(existingSub);
          if (quiz?.interviewCompleted) {
            completedRef.current = true;
            router.replace(
              `/sv/lop/${classId}/bai-tap/${assignmentId}/ket-qua`
            );
            return;
          }
          setLegacySubmission(existingSub);
          setAssignment(a);
          setExamConfig(cfg);
          const resolvedQs = resolveQuestionsForSubmission(cfg, quiz);
          setAttemptQuestions(resolvedQs);

          const res = await fetch("/fake_api/fake_ai/van_dap_ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "init",
              assignmentTitle: a.title,
              questions: resolvedQs,
              answers: quiz?.answers ?? {},
              trueFalseAnswers: quiz?.trueFalseAnswers ?? {},
            }),
          });
          const data = (await res.json()) as { items?: VivaExamItem[] };
          if (!active) return;
          setVivaItems(data.items ?? []);
          setIsLoading(false);
          return;
        }

        if (!existingDraft) {
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/lam-bai`);
          return;
        }

        if (existingDraft.step === "essay" && getEffectiveEssayCount(cfg) > 0) {
          router.replace(`/sv/lop/${classId}/bai-tap/${assignmentId}/tu-luan`);
          return;
        }

        const byNum = new Map(cfg.questions.map((q) => [q.number, q]));
        const resolvedQs = existingDraft.selectedQuestionNumbers
          .map((n) => byNum.get(n))
          .filter((q): q is ExamQuestion => Boolean(q));
        const finalQs = resolvedQs.length > 0 ? resolvedQs : cfg.questions;

        setAssignment(a);
        setExamConfig(cfg);
        setAttemptQuestions(finalQs);
        setDraft(existingDraft);
        draftRef.current = existingDraft;
        setFocusViolations(existingDraft.focusViolations ?? 0);
        violationsRef.current = existingDraft.focusViolations ?? 0;

        const left = Math.max(
          0,
          Math.floor(
            (new Date(existingDraft.deadlineIso).getTime() - Date.now()) / 1000
          )
        );
        setRemainingSeconds(left);

        // Kiểm tra xem draft đã có vivaExamItems hợp lệ (kèm sourceQuestionType) chưa
        const savedItems = existingDraft.vivaExamItems;
        const hasValidSavedItems =
          Array.isArray(savedItems) &&
          savedItems.length > 0 &&
          savedItems.every((it) => Boolean(it.sourceQuestionType));

        if (hasValidSavedItems) {
          setVivaItems(savedItems);
          itemsRef.current = savedItems;
          setMcAnswers(existingDraft.vivaMcAnswers ?? {});
          setTfAnswers(existingDraft.vivaTfAnswers ?? {});
          const restoredSubs = existingDraft.vivaEssaySubmissions ?? {};
          setEssaySubmissions(restoredSubs);
          essaySubsRef.current = restoredSubs;
          const initEdits: Record<number, boolean> = {};
          for (const sub of Object.values(restoredSubs)) {
            if (sub.ocrStatus === "needs_review") {
              initEdits[sub.questionNumber] = true;
            }
          }
          setEditingMap(initEdits);
          setIsLoading(false);
          return;
        }

        const res = await fetch("/fake_api/fake_ai/van_dap_ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "init",
            assignmentTitle: a.title,
            questions: finalQs,
            answers: existingDraft.answers,
            trueFalseAnswers: existingDraft.trueFalseAnswers,
          }),
        });
        const data = (await res.json()) as { items?: VivaExamItem[] };
        if (!active) return;

        const builtItems = data.items ?? [];
        setVivaItems(builtItems);
        itemsRef.current = builtItems;
        persistVivaDraft({ vivaExamItems: builtItems });
        setIsLoading(false);
      } catch (error) {
        if (!active) return;
        toast.showError(extractErrorMessage(error));
        router.replace(`/sv/lop/${classId}`);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [assignmentId, classId, persistVivaDraft, profile, router, toast]);

  // Chấm lô toàn bộ Vấn đáp AI (Phần I trắc nghiệm/Đ-S thay số + Phần II tự luận nhiều ảnh/OCR)
  const evaluateAllVivaAnswers = useCallback(async (): Promise<{
    records: InterviewQuestionRecord[];
    understandingPct: number;
  }> => {
    // Rút gọn ảnh inline base64 nặng trước khi gửi lên API để không bao giờ vượt giới hạn body
    const lightweightEssaySubs: Record<string, EssaySubmissionItem> = {};
    for (const [k, sub] of Object.entries(essaySubsRef.current)) {
      const imgs = getEssayItemImages(sub).map((img) => ({
        ...img,
        imageUrl: img.imageUrl.startsWith("data:")
          ? "inline://attached"
          : img.imageUrl,
      }));
      lightweightEssaySubs[k] = {
        ...sub,
        images: imgs,
        imageUrl: imgs[0]?.imageUrl ?? null,
      };
    }

    try {
      const res = await fetch("/fake_api/fake_ai/van_dap_ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "evaluate_batch",
          items: itemsRef.current,
          mcAnswers: mcRef.current,
          tfAnswers: tfRef.current,
          essaySubmissions: lightweightEssaySubs,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          records?: InterviewQuestionRecord[];
          understandingPct?: number;
        };
        // Khôi phục lại danh sách ảnh gốc của client vào records
        const mergedRecords = (data.records ?? []).map((rec) => {
          const origSub = essaySubsRef.current[String(rec.number)];
          const origImgs = getEssayItemImages(origSub);
          if (origImgs.length > 0) {
            return { ...rec, images: origImgs };
          }
          return rec;
        });
        return {
          records: mergedRecords,
          understandingPct:
            typeof data.understandingPct === "number"
              ? data.understandingPct
              : 0,
        };
      }
    } catch {
      // Fallback chấm cục bộ bên dưới để không bao giờ chặn chuyển sang Phần III Tự luận
    }

    // Fallback cục bộ cho chế độ giả lập
    const fallbackRecords: InterviewQuestionRecord[] = itemsRef.current.map(
      (item) => {
        const key = String(item.number);
        if (item.mode === "convert_essay") {
          const origSub = essaySubsRef.current[key];
          const imgs = getEssayItemImages(origSub);
          const ocrText = (origSub?.ocrText ?? "").trim();
          return {
            number: item.number,
            mode: "convert_essay",
            sourceQuestionType: item.sourceQuestionType ?? "singleChoice",
            subStatements:
              item.sourceQuestionType === "trueFalse"
                ? item.options.map((o) => ({ label: o.label, text: o.text }))
                : undefined,
            question: item.question,
            studentAnswer:
              ocrText ||
              (imgs.length > 0 ? `(Đã nộp ${imgs.length} ảnh viết tay)` : ""),
            images: imgs,
            ocrText: ocrText || null,
            ocrConfidence: origSub?.ocrConfidence ?? null,
            ocrStatus: origSub?.ocrStatus ?? null,
            expectedAnswer: item.expectedAnswer,
            isCorrect: imgs.length > 0 || ocrText.length > 0,
            rating: imgs.length > 0 || ocrText.length > 0 ? "kha" : "can_cai_thien",
            sourceQuestions: [item.sourceQuestionNumber],
            aiFeedback:
              imgs.length > 0
                ? "Đã ghi nhận bài làm tự luận viết tay để Giảng viên đối chiếu."
                : "Chưa tải ảnh bài làm tự luận cho câu này.",
          };
        }
        const picked = mcRef.current[key] ?? "";
        const tf = tfRef.current[key] ?? {};
        const studentAnswer =
          item.questionType === "trueFalse"
            ? Object.entries(tf)
              .map(([k, v]) => `${k}: ${v ? "Đúng" : "Sai"}`)
              .join(", ") || "Chưa chọn"
            : picked
              ? `Chọn ${picked}`
              : "Chưa chọn";
        return {
          number: item.number,
          mode: "repeat_objective",
          sourceQuestionType:
            item.questionType === "trueFalse" ? "trueFalse" : "singleChoice",
          question: item.question,
          studentAnswer,
          expectedAnswer: item.expectedAnswer,
          isCorrect: studentAnswer !== "Chưa chọn",
          rating: studentAnswer !== "Chưa chọn" ? "dat" : "can_cai_thien",
          sourceQuestions: [item.sourceQuestionNumber],
          aiFeedback: "Đã ghi nhận câu trả lời kiểm tra lại.",
        };
      }
    );
    return { records: fallbackRecords, understandingPct: 75 };
  }, []);

  // Tự động nộp toàn bộ bài thi khi hết giờ hoặc vi phạm rời màn hình lần cuối
  const handleEmergencySubmit = useCallback(
    async (reason: string) => {
      if (
        isAutoSubmittingRef.current ||
        completedRef.current ||
        !profile ||
        !assignment ||
        !examConfig
      ) {
        return;
      }
      isAutoSubmittingRef.current = true;
      completedRef.current = true;

      try {
        const evaluated = await evaluateAllVivaAnswers();
        const latestDraft = persistVivaDraft({
          vivaRecords: evaluated.records,
          vivaUnderstandingPct: evaluated.understandingPct,
          vivaCompleted: true,
        });

        if (latestDraft) {
          await finalizeAndSubmitExam({
            assignmentId: assignment.id,
            assignmentTitle: assignment.title,
            studentId: profile.id,
            studentName: profile.fullName,
            maxScore: assignment.maxScore,
            examConfig,
            attemptQuestions,
            draft: latestDraft,
            autoSubmitted: true,
            submitReason: reason,
          });
        }
        toast.showError("Bài thi đã tự động nộp do hết thời gian hoặc vi phạm.");
        router.replace(
          `/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`
        );
      } catch (error) {
        isAutoSubmittingRef.current = false;
        completedRef.current = false;
        toast.showError(extractErrorMessage(error));
      }
    },
    [
      assignment,
      attemptQuestions,
      classId,
      evaluateAllVivaAnswers,
      examConfig,
      persistVivaDraft,
      profile,
      router,
      toast,
    ]
  );

  // Đồng hồ đếm ngược
  useEffect(() => {
    if (isLoading || !draft || completedRef.current) return;
    const deadlineMs = new Date(draft.deadlineIso).getTime();
    const id = window.setInterval(() => {
      if (completedRef.current) {
        window.clearInterval(id);
        return;
      }
      const left = Math.floor((deadlineMs - Date.now()) / 1000);
      if (left <= 0) {
        window.clearInterval(id);
        setRemainingSeconds(0);
        void handleEmergencySubmit(SUBMIT_REASON_TIMEOUT);
      } else {
        setRemainingSeconds(left);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [draft, handleEmergencySubmit, isLoading]);

  // Giám sát Thi Tập trung
  useEffect(() => {
    if (isLoading || !draft || !examConfig) return;
    const maxV = examConfig.maxFocusViolations || 3;

    const handleVisibility = () => {
      if (!document.hidden || completedRef.current) return;
      const now = Date.now();
      if (now < filePickerGraceUntilRef.current) return;
      if (now - lastViolationTsRef.current < 1500) return;
      lastViolationTsRef.current = now;

      const next = violationsRef.current + 1;
      violationsRef.current = next;
      setFocusViolations(next);
      persistVivaDraft({ focusViolations: next });

      if (next >= maxV) {
        void handleEmergencySubmit(SUBMIT_REASON_LEFT_SCREEN);
      } else {
        setViolationModalMsg(
          `Hệ thống ghi nhận bạn vừa rời màn hình trong bước Vấn đáp AI (Vi phạm ${next}/${maxV}).`
        );
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [draft, examConfig, handleEmergencySubmit, isLoading, persistVivaDraft]);

  const handleBeforeOpenFilePicker = () => {
    filePickerGraceUntilRef.current = Date.now() + 60_000;
    const clearGraceOnFocus = () => {
      window.setTimeout(() => {
        filePickerGraceUntilRef.current = 0;
      }, 1000);
      window.removeEventListener("focus", clearGraceOnFocus);
    };
    window.addEventListener("focus", clearGraceOnFocus);
  };

  // Upload nhiều ảnh + OCR cho 1 câu làm sai ở Phần II Vấn đáp AI
  const handleFilesSelected = (item: VivaExamItem, files: File[]) => {
    filePickerGraceUntilRef.current = 0;
    if (!profile || !assignment || isFinishing) return;
    setActiveNumber(item.number);
    const currentItem =
      essaySubsRef.current[String(item.number)] ??
      createInitialEssayItem(item.number);
    const subStatements =
      item.sourceQuestionType === "trueFalse"
        ? item.options.map((o) => ({ label: o.label, text: o.text }))
        : undefined;

    void uploadMultipleImagesAndRunOcr({
      files,
      assignmentId: assignment.id,
      studentId: profile.id,
      questionNumber: item.number,
      displayNumber: item.number,
      questionText: item.question,
      topic: item.topic,
      subStatements,
      scope: "viva",
      currentItem,
      onUpdate: (updater) => updateVivaEssayItem(item.number, updater),
      onSetEditing: (editing) =>
        setEditingMap((prev) => ({ ...prev, [item.number]: editing })),
      onSuccessToast: (msg) => toast.showSuccess(msg),
      onErrorToast: (msg) => toast.showError(msg),
    });
  };

  const handleRemoveImage = (itemNumber: number, imageId: string) => {
    const current = essaySubsRef.current[String(itemNumber)];
    const targetImg = getEssayItemImages(current).find((i) => i.id === imageId);
    if (targetImg?.storagePath) {
      void essayStorageService.deleteEssayImage(targetImg.storagePath);
    }
    updateVivaEssayItem(itemNumber, (prev) => {
      const remaining = getEssayItemImages(prev).filter((i) => i.id !== imageId);
      if (remaining.length === 0) {
        return createInitialEssayItem(itemNumber);
      }
      const first = remaining[0];
      const rebuiltOcr = prev.studentEditedOcr
        ? prev.ocrText
        : remaining
          .map((img, idx) =>
            remaining.length > 1
              ? `[Trang ${idx + 1}]\n${(img.ocrText ?? "").trim()}`
              : (img.ocrText ?? "").trim()
          )
          .filter(Boolean)
          .join("\n\n") || prev.ocrText;
      return {
        ...prev,
        images: remaining,
        imageUrl: first.imageUrl,
        storagePath: first.storagePath ?? null,
        storageProvider: first.storageProvider ?? null,
        fileName: first.fileName ?? null,
        fileSizeBytes: first.fileSizeBytes ?? null,
        uploadStatus: "uploaded",
        ocrText: rebuiltOcr,
      };
    });
  };

  const handleConfirmOcr = (itemNumber: number) => {
    const sub = essaySubsRef.current[String(itemNumber)];
    if (!sub || !sub.ocrText.trim()) {
      toast.showError("Nội dung bản đọc công thức không được để trống.");
      return;
    }
    updateVivaEssayItem(itemNumber, (prev) => ({
      ...prev,
      ocrStatus: "confirmed",
      ocrWarning: null,
      ocrHighlightSnippet: null,
    }));
    setEditingMap((prev) => ({ ...prev, [itemNumber]: false }));
    toast.showSuccess(`Đã xác nhận bản đọc công thức Câu ${itemNumber}.`);
  };

  // Hoàn thành Vấn đáp AI -> mở Phần III Tự luận hoặc nộp luôn nếu không có Tự luận
  const handleFinishViva = async () => {
    if (!assignment || !examConfig || !profile || isFinishing) return;
    setIsFinishing(true);
    setConfirmOpen(false);
    completedRef.current = true;

    try {
      const evaluated = await evaluateAllVivaAnswers();
      const totalEssayCount = getEffectiveEssayCount(examConfig);
      const summaryText = `Hoàn thành Vấn đáp AI (${evaluated.records.length} câu) — Mức hiểu bản chất đạt ${evaluated.understandingPct}%.`;

      // Luồng cũ nếu đã có submission trước đó
      if (legacySubmission && !draftRef.current) {
        if (evaluated.records.length > 0) {
          await interviewAnswersService.upsertAnswers({
            submissionId: legacySubmission.id,
            records: evaluated.records.map((r) => ({
              ...r,
              submissionId: legacySubmission.id,
            })),
          });
        }
        await submissionsService.update(legacySubmission.id, {
          interviewCompleted: true,
        });
        toast.showSuccess("Đã hoàn thành Vấn đáp AI!");
        router.replace(
          `/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`
        );
        return;
      }

      const updatedDraft = persistVivaDraft({
        step: totalEssayCount > 0 ? "essay" : "viva",
        vivaRecords: evaluated.records,
        vivaCompleted: true,
        vivaUnderstandingPct: evaluated.understandingPct,
        vivaAiSummary: summaryText,
      });

      if (totalEssayCount > 0) {
        toast.showSuccess(
          `Đã hoàn thành Vấn đáp AI! Mở khóa ${totalEssayCount} câu Tự luận viết tay.`
        );
        router.push(
          `/sv/lop/${classId}/bai-tap/${assignment.id}/tu-luan`
        );
        return;
      }

      if (updatedDraft) {
        await finalizeAndSubmitExam({
          assignmentId: assignment.id,
          assignmentTitle: assignment.title,
          studentId: profile.id,
          studentName: profile.fullName,
          maxScore: assignment.maxScore,
          examConfig,
          attemptQuestions,
          draft: updatedDraft,
          autoSubmitted: false,
        });
      }
      toast.showSuccess("Đã hoàn thành Vấn đáp AI & nộp bài thi!");
      router.replace(
        `/sv/lop/${classId}/bai-tap/${assignment.id}/ket-qua`
      );
    } catch (error) {
      completedRef.current = false;
      setIsFinishing(false);
      toast.showError(
        `Không thể hoàn tất Vấn đáp AI: ${extractErrorMessage(error)}`
      );
    }
  };

  const repeatItems = useMemo(
    () => vivaItems.filter((it) => it.mode === "repeat_objective"),
    [vivaItems]
  );
  const essayItems = useMemo(
    () => vivaItems.filter((it) => it.mode === "convert_essay"),
    [vivaItems]
  );

  const isItemAnswered = useCallback(
    (item: VivaExamItem): boolean => {
      const key = String(item.number);
      if (item.mode === "convert_essay") {
        const sub = essaySubmissions[key];
        const imgs = getEssayItemImages(sub);
        return imgs.length > 0 && sub?.ocrStatus === "confirmed";
      }
      if (item.questionType === "trueFalse") {
        const tf = tfAnswers[key];
        return (
          Boolean(tf) &&
          item.options.length > 0 &&
          Object.keys(tf).length === item.options.length
        );
      }
      return Boolean(mcAnswers[key]);
    },
    [essaySubmissions, mcAnswers, tfAnswers]
  );

  const isItemPartial = useCallback(
    (item: VivaExamItem): boolean => {
      const key = String(item.number);
      if (item.mode === "convert_essay") {
        const sub = essaySubmissions[key];
        const imgs = getEssayItemImages(sub);
        return imgs.length > 0 && sub?.ocrStatus !== "confirmed";
      }
      if (item.questionType === "trueFalse") {
        const tf = tfAnswers[key];
        const cnt = tf ? Object.keys(tf).length : 0;
        return cnt > 0 && cnt < item.options.length;
      }
      return false;
    },
    [essaySubmissions, tfAnswers]
  );

  const scrollToItem = (num: number) => {
    setActiveNumber(num);
    const el = document.getElementById(`viva-q-${num}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  if (isLoading || !assignment || !examConfig) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F7F5] text-[#50635D]">
        <Loader2 className="h-8 w-8 animate-spin text-[#1B3B2E]" />
        <p className="text-sm font-medium">AI đang phân tích bài làm</p>
      </div>
    );
  }

  const repeatAnswered = repeatItems.filter((it) => isItemAnswered(it)).length;
  const essayAnswered = essayItems.filter((it) => isItemAnswered(it)).length;
  const essayNeedsReview = essayItems.filter((it) => {
    const sub = essaySubmissions[String(it.number)];
    return (
      getEssayItemImages(sub).length > 0 && sub?.ocrStatus === "needs_review"
    );
  }).length;
  const totalAnswered = repeatAnswered + essayAnswered;
  const unansweredCount = Math.max(0, vivaItems.length - totalAnswered);
  const essayCount = getEffectiveEssayCount(examConfig);
  const maxViolations = examConfig.maxFocusViolations ?? 3;
  const ctaLabel =
    essayCount > 0
      ? `Hoàn thành`
      : "Nộp bài thi";

  return (
    <div className="min-h-screen bg-[#F5F7F5] pb-16">
      {/* Sticky Top Header (Matches Step 1) */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8E4] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#1B3B2E] font-serif text-lg font-extrabold text-white">
              m
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold text-[#111827] sm:text-base">
                Vấn đáp AI · {assignment.title}
              </h1>
              <p className="truncate text-xs text-[#6B7280]">
                Bước 2/3 · Đã lưu {attemptQuestions.length} câu Phần I &amp; II ·
                Phần 1: Câu đúng ({repeatItems.length}) · Phần 2: Câu sai (
                {essayItems.length})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl border border-[#C8DEC1] bg-[#EDF6ED] px-3 py-1.5 text-xs font-bold text-[#15803D]">
              Phần I &amp; II: Đã lưu
            </span>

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
              Thi Tập trung ({Math.min(focusViolations, maxViolations)}/{maxViolations})
            </span>

            {remainingSeconds != null && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-mono text-sm font-extrabold tabular-nums ${remainingSeconds <= 60
                  ? "bg-[#B91C1C] text-white"
                  : "bg-[#1B3B2E] text-white"
                  }`}
              >
                <Clock className="h-4 w-4 text-[#D4F077]" />
                <span>{formatCountdown(remainingSeconds)}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main 2-Column Exam Workspace (Identical Layout to Step 1!) */}
      <div className="mx-auto mt-6 grid max-w-[1220px] gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_320px]">
        {/* Left: 2 Sections (1. Câu làm đúng - Thay số | 2. Câu làm sai - Tự luận viết tay giống Phần III) */}
        <div className="space-y-6">
          {/* Phần I · Câu làm đúng (Kiểm tra thay số — Trắc nghiệm / Đúng-Sai) */}
          {repeatItems.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C8DEC1] bg-[#EDF6ED] px-5 py-3.5">
                <div>
                  <h2 className="text-[15px] font-extrabold text-[#1B3B2E]">
                    Phần 1: Câu đúng (
                    {repeatItems.length === 1
                      ? `Câu ${repeatItems[0].number}`
                      : `Câu ${repeatItems[0].number} – Câu ${repeatItems[repeatItems.length - 1].number}`}
                    )
                  </h2>
                  <p className="mt-0.5 text-xs text-[#50635D]">
                    Chọn lại đáp án để xác minh mức độ hiểu bài (tránh đoán mò).
                  </p>
                </div>
                <span className="rounded-lg border border-[#B7D8BA] bg-white/80 px-3 py-1 text-xs font-bold text-[#1B3B2E]">
                  Đã làm {repeatAnswered}/{repeatItems.length} câu
                </span>
              </div>

              {repeatItems.map((item) => {
                const key = String(item.number);
                const isActive = activeNumber === item.number;
                const isTf = item.questionType === "trueFalse";
                const picked = mcAnswers[key];
                const tfMap = tfAnswers[key] ?? {};
                const tfPickedCount = Object.keys(tfMap).length;
                const tfAllPicked =
                  isTf &&
                  item.options.length > 0 &&
                  tfPickedCount === item.options.length;

                return (
                  <article
                    key={item.number}
                    id={`viva-q-${item.number}`}
                    onClick={() => setActiveNumber(item.number)}
                    className={`scroll-mt-24 rounded-2xl border bg-white p-5 transition sm:p-6 ${isActive
                      ? "border-[#9FBFA5] shadow-[0_2px_10px_rgba(27,59,46,0.06)]"
                      : "border-[#E2E8E4]"
                      }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11.5px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        CÂU {item.number}
                      </p>
                      {isTf ? (
                        <span
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold ${tfAllPicked
                            ? "border border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
                            : tfPickedCount > 0
                              ? "border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                              : "bg-[#F3F4F6] text-[#6B7280]"
                            }`}
                        >
                          {tfPickedCount > 0
                            ? `Đã chọn ${tfPickedCount}/${item.options.length} ý`
                            : "Chưa chọn"}
                        </span>
                      ) : (
                        <span
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold ${picked
                            ? "border border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
                            : "bg-[#F3F4F6] text-[#6B7280]"
                            }`}
                        >
                          {picked ? `Đã chọn ${picked}` : "Chưa chọn"}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 text-[15.5px] font-normal leading-relaxed text-[#111827]">
                      <LatexText text={item.question} />
                    </div>

                    {isTf ? (
                      <div className="mt-4 space-y-2.5">
                        {item.options.map((opt) => {
                          const labelKey = opt.label.toUpperCase();
                          const val = tfMap[labelKey];
                          const pickTf = (boolVal: boolean) => {
                            if (isFinishing) return;
                            setActiveNumber(item.number);
                            setTfAnswers((prev) => ({
                              ...prev,
                              [key]: {
                                ...(prev[key] ?? {}),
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
                    ) : (
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {item.options.map((opt) => {
                          const isSelected = picked === opt.label;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              disabled={isFinishing}
                              onClick={() => {
                                setActiveNumber(item.number);
                                setMcAnswers((prev) => ({
                                  ...prev,
                                  [key]: opt.label,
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
                    )}
                  </article>
                );
              })}
            </section>
          )}

          {/* Phần II · Câu làm sai (Chuyển sang Tự luận viết tay — Tải nhiều ảnh + OCR giống Phần III) */}
          {essayItems.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] px-5 py-3.5">
                <div>
                  <h2 className="text-[15px] font-extrabold text-[#92400E]">
                    Phần 2: Câu sai (
                    {essayItems.length === 1
                      ? `Câu ${essayItems[0].number}`
                      : `Câu ${essayItems[0].number} – Câu ${essayItems[essayItems.length - 1].number}`}
                    )
                  </h2>
                  <p className="mt-0.5 text-xs text-[#92400E]/85">
                    Các câu làm chưa đúng ở Bước 1 chuyển sang Tự luận viết tay
                    (câu Đúng/Sai làm tự luận đầy đủ cả 4 ý). Chụp và tải một
                    hoặc nhiều ảnh bài làm, sau đó xác nhận bản đọc OCR.
                  </p>
                </div>
                <span className="rounded-lg border border-[#FCD34D] bg-white/90 px-3 py-1 text-xs font-bold text-[#92400E]">
                  Đã xác nhận {essayAnswered}/{essayItems.length} câu
                </span>
              </div>

              {essayItems.map((item) => {
                const key = String(item.number);
                const sub =
                  essaySubmissions[key] ?? createInitialEssayItem(item.number);
                const imgs = getEssayItemImages(sub);
                const isEditing = Boolean(editingMap[item.number]);
                const isConfirmed =
                  imgs.length > 0 && sub.ocrStatus === "confirmed";
                const isWarning =
                  imgs.length > 0 && sub.ocrStatus === "needs_review";
                const isUploadError =
                  sub.uploadStatus === "error" && imgs.length === 0;
                const isActive = activeNumber === item.number;
                const isTfEssay =
                  item.sourceQuestionType === "trueFalse" &&
                  item.options.length > 0;

                const cardBorderCls = isWarning
                  ? "border-[1.8px] border-[#FCD34D] bg-[#FFFDF7]"
                  : isUploadError
                    ? "border-[#FCA5A5] bg-white"
                    : isActive
                      ? "border-[#9FBFA5] bg-white shadow-[0_2px_10px_rgba(27,59,46,0.06)]"
                      : "border-[#E2E8E4] bg-white";

                return (
                  <article
                    key={item.number}
                    id={`viva-q-${item.number}`}
                    onClick={() => setActiveNumber(item.number)}
                    className={`scroll-mt-24 rounded-2xl border p-5 transition sm:p-6 ${cardBorderCls}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[11.5px] font-extrabold tracking-wider text-[#1B3B2E] uppercase">
                          CÂU {item.number}
                        </p>
                        {isTfEssay && (
                          <span className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-bold text-[#B45309]">
                            Đúng/Sai · Tự luận {item.options.length} ý
                          </span>
                        )}
                      </div>

                      {isConfirmed ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#B7D8BA] bg-[#EDF6ED] px-2.5 py-1 text-xs font-bold text-[#15803D]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đã tải {imgs.length} ảnh &amp; Xác nhận bản đọc
                        </span>
                      ) : isWarning ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#92400E]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Cảnh báo: Cần kiểm tra &amp; sửa bản đọc công thức
                        </span>
                      ) : isUploadError ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-bold text-[#B91C1C]">
                          <XCircle className="h-3.5 w-3.5" />
                          Lỗi tải ảnh — Cần tải lại
                        </span>
                      ) : (
                        <span className="rounded-lg border border-[#E2E8E4] bg-[#F3F4F6] px-2.5 py-1 text-xs font-bold text-[#6B7280]">
                          Chưa tải ảnh bài làm
                        </span>
                      )}
                    </div>

                    {/* Đề bài (không in đậm) */}
                    <div className="mt-3 text-[15.5px] font-normal leading-relaxed text-[#111827]">
                      <LatexText text={item.question} />
                    </div>

                    {/* Nếu câu Đúng/Sai làm sai -> hiển thị đầy đủ cả 4 ý yêu cầu làm tự luận */}
                    {isTfEssay && (
                      <div className="mt-3.5 rounded-xl border border-[#FDE68A] bg-[#FFFDF5] p-3.5">
                        <p className="mb-2.5 text-xs font-bold text-[#92400E]">
                          Yêu cầu trình bày tự luận, chứng minh / giải thích đầy
                          đủ cả {item.options.length} ý dưới đây trên giấy rồi
                          chụp ảnh nộp bài:
                        </p>
                        <div className="space-y-2">
                          {item.options.map((opt) => (
                            <div
                              key={opt.label}
                              className="flex items-start gap-2.5 rounded-lg border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#111827]"
                            >
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FEF3C7] text-xs font-extrabold text-[#92400E]">
                                {opt.label}
                              </span>
                              <div className="min-w-0 flex-1 pt-0.5 font-normal leading-snug">
                                <LatexText text={opt.text} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Khung 2 cột tải nhiều ảnh + OCR giống hệt Phần III */}
                    <HandwrittenEssayUploader
                      displayNumber={item.number}
                      item={sub}
                      isEditing={isEditing}
                      disabled={isFinishing}
                      onBeforeOpenFilePicker={handleBeforeOpenFilePicker}
                      onFilesSelected={(files) =>
                        handleFilesSelected(item, files)
                      }
                      onRemoveImage={(imgId) =>
                        handleRemoveImage(item.number, imgId)
                      }
                      onOcrTextChange={(nextText) =>
                        updateVivaEssayItem(item.number, (prev) => ({
                          ...prev,
                          ocrText: nextText,
                          studentEditedOcr: true,
                        }))
                      }
                      onConfirmOcr={() => handleConfirmOcr(item.number)}
                      onStartEditOcr={() =>
                        setEditingMap((prev) => ({
                          ...prev,
                          [item.number]: true,
                        }))
                      }
                      onPreviewImage={(preview) => setPreviewImage(preview)}
                    />
                  </article>
                );
              })}
            </section>
          )}

          {/* Mobile CTA */}
          <div className="lg:hidden">
            <button
              type="button"
              disabled={isFinishing}
              onClick={() => setConfirmOpen(true)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-extrabold text-white transition hover:bg-[#142D23] disabled:opacity-60"
            >
              {isFinishing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Sticky Navigator (Identical Style to Step 1!) */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-[#E2E8E4] bg-white p-5 shadow-[0_1px_3px_rgba(16,24,40,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold text-[#111827]">
                Tổng quan ({vivaItems.length} câu)
              </h2>
              <span className="shrink-0 rounded-lg border border-[#C8DEC1] bg-[#EDF6ED] px-2.5 py-1 text-xs font-bold text-[#15803D]">
                {totalAnswered} / {vivaItems.length} đã xong
              </span>
            </div>

            <div className="mt-4 space-y-3.5">
              {/* Group 1: Câu làm đúng — Thay số */}
              {repeatItems.length > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#FAFBF9] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#111827]">
                      Phần 1: Câu đúng (
                      {repeatItems.length === 1
                        ? repeatItems[0].number
                        : `${repeatItems[0].number}–${repeatItems[repeatItems.length - 1].number}`}
                      )
                    </span>
                    <span
                      className={`font-extrabold ${repeatAnswered === repeatItems.length
                        ? "text-[#15803D]"
                        : "text-[#B45309]"
                        }`}
                    >
                      {repeatAnswered}/{repeatItems.length}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {repeatItems.map((item) => {
                      const done = isItemAnswered(item);
                      const partial = isItemPartial(item);
                      const isActive = activeNumber === item.number;
                      return (
                        <button
                          key={item.number}
                          type="button"
                          onClick={() => scrollToItem(item.number)}
                          className={`flex h-9 items-center justify-center rounded-lg border text-xs font-extrabold transition ${isActive
                            ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
                            : done
                              ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#1B3B2E]"
                              : partial
                                ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
                                : "border-[#E2E8E4] bg-white text-[#4B5563] hover:border-[#1B3B2E]"
                            }`}
                        >
                          {item.number}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group 2: Câu làm sai — Chuyển Tự luận viết tay */}
              {essayItems.length > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#FAFBF9] p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#111827]">
                      Phần 2: Câu sai (
                      {essayItems.length === 1
                        ? essayItems[0].number
                        : `${essayItems[0].number}–${essayItems[essayItems.length - 1].number}`}
                      )
                    </span>
                    <span
                      className={`font-extrabold ${essayAnswered === essayItems.length
                        ? "text-[#15803D]"
                        : "text-[#D97706]"
                        }`}
                    >
                      {essayAnswered}/{essayItems.length}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {essayItems.map((item) => {
                      const done = isItemAnswered(item);
                      const partial = isItemPartial(item);
                      const isActive = activeNumber === item.number;
                      return (
                        <button
                          key={item.number}
                          type="button"
                          onClick={() => scrollToItem(item.number)}
                          className={`flex h-9 items-center justify-center rounded-lg border text-xs font-extrabold transition ${isActive
                            ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
                            : done
                              ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#1B3B2E]"
                              : partial
                                ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
                                : "border-[#E2E8E4] bg-white text-[#4B5563] hover:border-[#1B3B2E]"
                            }`}
                        >
                          {item.number}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group 3: Phần III Tự luận viết tay (đang khóa) */}
              {essayCount > 0 && (
                <div className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8] p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#374151]">
                      Phần III · Tự luận viết tay ({essayCount} câu)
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
                        <span>{attemptQuestions.length + i + 1}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-[#6B7280]">
                    Mở khóa ngay sau khi bạn hoàn thành Vấn đáp AI.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isFinishing}
              onClick={() => setConfirmOpen(true)}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] px-4 text-xs font-extrabold text-white transition hover:bg-[#142D23] disabled:opacity-60 sm:text-sm"
            >
              {isFinishing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span className="truncate">{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Confirm Finish Viva Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Xác nhận hoàn thành Vấn đáp AI"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Kiểm tra lại
            </button>
            <button
              type="button"
              disabled={isFinishing}
              onClick={() => void handleFinishViva()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
            >
              {isFinishing && <Loader2 className="h-4 w-4 animate-spin" />}
              {ctaLabel}
            </button>
          </>
        }
      >
        <div className="space-y-2.5 text-sm leading-relaxed text-[#374151]">
          <p>
            Bạn đã hoàn thành{" "}
            <strong className="text-[#1B3B2E]">
              {totalAnswered}/{vivaItems.length} câu
            </strong>{" "}
            trong phần Vấn đáp AI
            {unansweredCount > 0
              ? ` (còn ${unansweredCount} câu chưa hoàn tất).`
              : "."}
          </p>
          {essayNeedsReview > 0 && (
            <p className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs font-semibold text-[#92400E]">
              Có {essayNeedsReview} câu tự luận vấn đáp đang có cảnh báo OCR
              chưa bấm &quot;Xác nhận bản đọc&quot;.
            </p>
          )}
          <p className="rounded-xl border border-[#C8DEC1] bg-[#EDF6ED] p-3 text-xs text-[#1B3B2E]">
            {essayCount > 0
              ? `Sau khi xác nhận, toàn bộ đáp án và ảnh bài làm tự luận Vấn đáp AI sẽ được lưu cho Giảng viên đối chiếu và mở khóa ngay ${essayCount} câu Tự luận viết tay.`
              : "Sau khi xác nhận, toàn bộ bài thi sẽ được nộp lên hệ thống."}
          </p>
        </div>
      </Modal>

      {/* Enlarge Image Lightbox Modal */}
      <Modal
        open={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.title ?? "Ảnh bài làm"}
        maxWidthClass="max-w-3xl"
      >
        {previewImage && (
          <div className="overflow-hidden rounded-xl border border-[#E2E8E4] bg-[#F9FAF9]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImage.url}
              alt={previewImage.title}
              className="max-h-[70vh] w-full object-contain"
            />
          </div>
        )}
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
            Quay lại Vấn đáp AI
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
