"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  ImageOff,
  Loader2,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ZoomIn,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import { ExamQuestionReviewCard } from "@/components/exam/ExamQuestionReviewCard";
import { LatexText } from "@/components/ui/LatexText";
import { Modal } from "@/components/ui/Modal";
import {
  type AssignmentModel,
  type ClassModel,
  type SubmissionModel,
  getStudentCodeText,
} from "@/lib/models/domain";
import {
  type InterviewQuestionRecord,
  getInterviewRatingLabel,
} from "@/lib/models/interview";
import {
  type AssignmentExamConfig,
  type EssayGradeItem,
  type EssaySubmissionItem,
  type SubmissionGradingDetails,
  applyEqualPointsToEssays,
  encodeQuizSubmissionContent,
  evaluateQuizSubmissionDetailed,
  getEssayItemImages,
  getExamScoreAllocation,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveEssaysForSubmission,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
} from "@/lib/models/exam";
import { classesService } from "@/lib/services/classes";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import { interviewAnswersService } from "@/lib/services/interview-answers";
import {
  essaySubmissionsService,
  mergeEssayAnswers,
} from "@/lib/services/essay-submissions";
import {
  compactEssayItemForAiPayload,
  compactVivaRecordsForAiPayload,
} from "@/lib/services/exam-draft";
import { extractErrorMessage, formatDateTimeVi } from "@/lib/utils/format";

type ReviewFilter = "all" | "objective" | "viva" | "essay";

function fmtPts(val: number): string {
  return Number(val.toFixed(2)).toString();
}

/**
 * Ô nhập điểm không hiện nút mũi tên tăng/giảm (spinner),
 * tự co giãn chiều rộng theo giá trị giảng viên nhập.
 */
function ResponsiveScoreInput({
  value,
  max,
  onChange,
  ariaLabel,
}: {
  value: number;
  max: number;
  onChange: (raw: string) => void;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState<string>(() => fmtPts(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(fmtPts(value));
    }
  }, [isFocused, value]);

  const displayed = isFocused ? draft : fmtPts(value);
  const sizerText = displayed.length > 0 ? displayed : "0";

  return (
    <div className="inline-grid items-center">
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 min-w-[3.25rem] whitespace-pre px-2.5 py-1.5 text-center text-sm font-extrabold"
      >
        {sizerText}
      </span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={displayed}
        onFocus={(e) => {
          setIsFocused(true);
          setDraft(fmtPts(value));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value;
          // Chỉ cho phép nhập chữ số và dấu thập phân (. hoặc ,)
          if (!/^[0-9]*[.,]?[0-9]*$/.test(next)) return;
          setDraft(next);
          if (next === "" || next === "." || next === ",") {
            onChange("0");
            return;
          }
          onChange(next);
        }}
        onBlur={() => {
          setIsFocused(false);
          const parsed = Number.parseFloat(draft.replace(",", "."));
          if (Number.isNaN(parsed)) {
            onChange("0");
            setDraft("0");
          } else {
            const clamped = Number(
              Math.max(0, Math.min(max, parsed)).toFixed(2)
            );
            onChange(String(clamped));
            setDraft(fmtPts(clamped));
          }
        }}
        className="col-start-1 row-start-1 w-full min-w-[3.25rem] rounded-lg border border-[#1B3B2E]/40 bg-white px-2.5 py-1.5 text-center text-sm font-extrabold text-[#111827] outline-none focus:border-[#1B3B2E]"
      />
    </div>
  );
}

export function SubmissionGradingWorkspace({
  classId,
  assignmentId,
  submissionId,
  initialFilter = "all",
}: {
  classId: string;
  assignmentId: string;
  submissionId: string;
  initialFilter?: ReviewFilter;
}) {
  const { profile } = useAuth();
  const toast = useToast();

  const [classModel, setClassModel] = useState<ClassModel | null>(null);
  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [examConfig, setExamConfig] = useState<AssignmentExamConfig | null>(
    null
  );
  const [submission, setSubmission] = useState<SubmissionModel | null>(null);
  const [vivaRecords, setVivaRecords] = useState<InterviewQuestionRecord[]>([]);
  const [sqlEssayAnswers, setSqlEssayAnswers] = useState<EssaySubmissionItem[]>(
    []
  );

  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [selectedObjectiveNum, setSelectedObjectiveNum] = useState<
    number | null
  >(null);
  const [showAllObjectiveCards, setShowAllObjectiveCards] = useState(true);
  const [showVivaDetails, setShowVivaDetails] = useState(true);
  const [showEssayDetails, setShowEssayDetails] = useState(true);

  // Đồng bộ cuộn 2 chiều giữa bài làm bên trái & Bảng Chấm bên phải
  const [activeSyncTarget, setActiveSyncTarget] = useState<string>(
    initialFilter === "viva"
      ? "viva"
      : initialFilter === "essay"
        ? "essay"
        : "objective"
  );
  const panelScrollRef = useRef<HTMLDivElement | null>(null);
  const panelInteractingRef = useRef(false);
  const manualJumpLockUntilRef = useRef(0);

  // Phần 2: Vấn đáp AI score states
  const [aiSuggestedVivaScore, setAiSuggestedVivaScore] = useState<number>(0);
  const [vivaLecturerScore, setVivaLecturerScore] = useState<number>(0);
  const [vivaAiRationale, setVivaAiRationale] = useState<string>("");

  // Phần 3: Tự luận score states
  const [gradeItems, setGradeItems] = useState<EssayGradeItem[]>([]);

  // Tách riêng Nhận xét của AI và Nhận xét của Giảng viên
  const [aiOverallFeedback, setAiOverallFeedback] = useState("");
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRunningAiGrade, setIsRunningAiGrade] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);

  // Modals
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [reviewRecord, setReviewRecord] =
    useState<InterviewQuestionRecord | null>(null);
  const [isCorrectDraft, setIsCorrectDraft] = useState<boolean | null>(null);
  const [expectedDraft, setExpectedDraft] = useState("");
  const [lecturerNoteDraft, setLecturerNoteDraft] = useState("");
  const [isSavingVivaReview, setIsSavingVivaReview] = useState(false);

  const runAiGradingSuggestion = useCallback(
    async (params: {
      studentName: string;
      assignmentTitle: string;
      objectiveScore: number;
      objectiveMaxScore: number;
      vivaMaxScore: number;
      essayMaxScore: number;
      objectiveQuestionCount: number;
      config: AssignmentExamConfig;
      sub: SubmissionModel;
      records: InterviewQuestionRecord[];
      essaysOverride?: EssaySubmissionItem[];
      preserveFeedback?: boolean;
    }) => {
      const quizData = resolveQuizDataFromSubmission(params.sub);
      const resolvedEssays = resolveEssaysForSubmission(params.config, quizData);
      const scaledEssays =
        params.essayMaxScore > 0
          ? applyEqualPointsToEssays(resolvedEssays, params.essayMaxScore)
          : resolvedEssays;

      if (scaledEssays.length === 0 && params.vivaMaxScore <= 0) return;

      const mergedEssayAns = params.essaysOverride ?? (quizData?.essayAnswers ?? []);

      setIsRunningAiGrade(true);
      try {
        const res = await fetch("/fake_api/fake_ai/grade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentName: params.studentName,
            assignmentTitle: params.assignmentTitle,
            objectiveScore: params.objectiveScore,
            objectiveMaxScore: params.objectiveMaxScore,
            vivaMaxScore: params.vivaMaxScore,
            essayMaxScore: params.essayMaxScore,
            objectiveQuestionCount: params.objectiveQuestionCount,
            essayQuestions: scaledEssays,
            essayAnswers: mergedEssayAns.map(compactEssayItemForAiPayload),
            vivaRecords: compactVivaRecordsForAiPayload(params.records),
            vivaUnderstandingPct: quizData?.vivaUnderstandingPct ?? null,
          }),
        });
        const data = (await res.json()) as {
          aiSuggestedVivaScore?: number;
          vivaAiRationale?: string;
          items?: EssayGradeItem[];
          overallFeedback?: string;
        };

        if (typeof data.aiSuggestedVivaScore === "number") {
          const clampedViva = Number(
            Math.max(
              0,
              Math.min(params.vivaMaxScore, data.aiSuggestedVivaScore)
            ).toFixed(2)
          );
          setAiSuggestedVivaScore(clampedViva);
          setVivaLecturerScore(clampedViva);
        }
        if (typeof data.vivaAiRationale === "string") {
          setVivaAiRationale(data.vivaAiRationale);
        }
        if (Array.isArray(data.items)) {
          setGradeItems(data.items);
        }
        if (data.overallFeedback) {
          setAiOverallFeedback(data.overallFeedback);
        }
      } catch (error) {
        toast.showError(
          `Không thể chạy AI gợi ý chấm: ${extractErrorMessage(error)}`
        );
      } finally {
        setIsRunningAiGrade(false);
      }
    },
    [toast]
  );

  const loadData = useCallback(async () => {
    if (!assignmentId || !submissionId) return;
    setIsLoading(true);
    try {
      const [cls, a, sub, sqlRecords, sqlEssays] = await Promise.all([
        classesService.getById(classId),
        assignmentsService.getById(assignmentId),
        submissionsService.getById(submissionId),
        interviewAnswersService.getBySubmission(submissionId),
        essaySubmissionsService.getBySubmission(submissionId).catch(() => []),
      ]);

      setClassModel(cls);
      setAssignment(a);
      setSubmission(sub);
      setSqlEssayAnswers(sqlEssays);

      if (!a || !sub) {
        setIsLoading(false);
        return;
      }

      const cfg = parseAssignmentExamConfig(a);
      setExamConfig(cfg);

      const quizData = resolveQuizDataFromSubmission(sub);
      const mergedEssaysForGrade = mergeEssayAnswers(
        sqlEssays,
        quizData?.essayAnswers ?? []
      );
      const mergedViva: InterviewQuestionRecord[] =
        quizData?.interviewRecords && quizData.interviewRecords.length > 0
          ? quizData.interviewRecords
          : sqlRecords;
      setVivaRecords(mergedViva);

      const attemptQs = resolveQuestionsForSubmission(cfg, quizData);
      const attemptEssays = resolveEssaysForSubmission(cfg, quizData);
      const alloc = getExamScoreAllocation(cfg, a.maxScore, attemptEssays);
      const detailedEval = quizData
        ? evaluateQuizSubmissionDetailed(
            quizData,
            attemptQs,
            alloc.objectiveMaxScore
          )
        : null;
      const objScore = detailedEval?.autoScore ?? sub.autoScore ?? 0;

      setFeedbackDraft(sub.feedback ?? "");
      setAiOverallFeedback(
        quizData?.gradingDetails?.aiOverallFeedback ??
          quizData?.interviewAiSummary ??
          ""
      );

      const saved = quizData?.gradingDetails;
      if (
        saved &&
        (saved.essayItems.length > 0 || saved.vivaLecturerScore != null)
      ) {
        setGradeItems(saved.essayItems);
        const savedVivaAi = saved.aiSuggestedVivaScore ?? 0;
        const savedVivaGv = saved.vivaLecturerScore ?? savedVivaAi;
        setAiSuggestedVivaScore(
          Math.min(alloc.vivaMaxScore, Math.max(0, savedVivaAi))
        );
        setVivaLecturerScore(
          Math.min(alloc.vivaMaxScore, Math.max(0, savedVivaGv))
        );
        setVivaAiRationale(saved.vivaAiRationale ?? "");
      } else if (attemptEssays.length > 0 || alloc.vivaMaxScore > 0) {
        void runAiGradingSuggestion({
          studentName: sub.student?.fullName ?? "Sinh viên",
          assignmentTitle: a.title,
          objectiveScore: objScore,
          objectiveMaxScore: alloc.objectiveMaxScore,
          vivaMaxScore: alloc.vivaMaxScore,
          essayMaxScore: alloc.essayMaxScore,
          objectiveQuestionCount: attemptQs.length,
          config: cfg,
          sub,
          records: mergedViva,
          essaysOverride: mergedEssaysForGrade,
          preserveFeedback: Boolean(sub.feedback && sub.feedback.trim()),
        });
      } else {
        setGradeItems([]);
        setAiSuggestedVivaScore(0);
        setVivaLecturerScore(0);
      }
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [assignmentId, classId, runAiGradingSuggestion, submissionId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const quizData = useMemo(
    () => (submission ? resolveQuizDataFromSubmission(submission) : null),
    [submission]
  );

  const attemptQuestions = useMemo(
    () =>
      examConfig ? resolveQuestionsForSubmission(examConfig, quizData) : [],
    [examConfig, quizData]
  );

  const rawAttemptEssays = useMemo(
    () => (examConfig ? resolveEssaysForSubmission(examConfig, quizData) : []),
    [examConfig, quizData]
  );

  const scoreAllocation = useMemo(
    () =>
      assignment && examConfig
        ? getExamScoreAllocation(examConfig, assignment.maxScore, rawAttemptEssays)
        : { objectiveMaxScore: 10, vivaMaxScore: 0, essayMaxScore: 0 },
    [assignment, examConfig, rawAttemptEssays]
  );

  const attemptEssays = useMemo(
    () =>
      scoreAllocation.essayMaxScore > 0
        ? applyEqualPointsToEssays(
            rawAttemptEssays,
            scoreAllocation.essayMaxScore
          )
        : rawAttemptEssays,
    [rawAttemptEssays, scoreAllocation.essayMaxScore]
  );

  const objectiveMaxScore = scoreAllocation.objectiveMaxScore;
  const vivaMaxScore = scoreAllocation.vivaMaxScore;
  const essayMaxScore = scoreAllocation.essayMaxScore;

  const detailedEval = useMemo(() => {
    if (!quizData) return null;
    return evaluateQuizSubmissionDetailed(
      quizData,
      attemptQuestions,
      objectiveMaxScore
    );
  }, [attemptQuestions, objectiveMaxScore, quizData]);

  const objectiveScore = detailedEval?.autoScore ?? submission?.autoScore ?? 0;

  const essayTotalScore = useMemo(() => {
    const sum = gradeItems.reduce(
      (acc, it) =>
        acc + (Number.isFinite(it.lecturerScore) ? it.lecturerScore : 0),
      0
    );
    return Number(Math.min(essayMaxScore, sum).toFixed(2));
  }, [essayMaxScore, gradeItems]);

  const clampedVivaScore = useMemo(
    () =>
      Number(
        Math.max(
          0,
          Math.min(
            vivaMaxScore,
            Number.isFinite(vivaLecturerScore) ? vivaLecturerScore : 0
          )
        ).toFixed(2)
      ),
    [vivaLecturerScore, vivaMaxScore]
  );

  const effectiveTotalMax = useMemo(() => {
    const sum = Number(
      (objectiveMaxScore + vivaMaxScore + essayMaxScore).toFixed(2)
    );
    return sum > 0 ? sum : (assignment?.maxScore ?? 10);
  }, [assignment?.maxScore, essayMaxScore, objectiveMaxScore, vivaMaxScore]);

  const finalTotalScore = useMemo(() => {
    const raw = objectiveScore + clampedVivaScore + essayTotalScore;
    return Number(Math.max(0, Math.min(effectiveTotalMax, raw)).toFixed(2));
  }, [clampedVivaScore, effectiveTotalMax, essayTotalScore, objectiveScore]);

  const understandingPct = useMemo(() => {
    if (quizData?.vivaUnderstandingPct != null) {
      return quizData.vivaUnderstandingPct;
    }
    if (vivaRecords.length === 0) return 0;
    const sum = vivaRecords.reduce((acc, r) => {
      if (r.rating === "dat" || r.isCorrect === true) return acc + 1;
      if (r.rating === "kha") return acc + 0.75;
      return acc + 0.35;
    }, 0);
    return Math.round((sum / vivaRecords.length) * 100);
  }, [quizData?.vivaUnderstandingPct, vivaRecords]);

  const handleUpdateEssayItemScore = (
    questionNumber: number,
    rawVal: string
  ) => {
    const parsed = Number.parseFloat(rawVal.replace(",", "."));
    setGradeItems((prev) =>
      prev.map((it) => {
        if (it.questionNumber !== questionNumber) return it;
        const safe = Number.isNaN(parsed)
          ? 0
          : Math.max(0, Math.min(it.maxPoints, parsed));
        return { ...it, lecturerScore: Number(safe.toFixed(2)) };
      })
    );
  };

  const handleUpdateVivaScore = (rawVal: string) => {
    const parsed = Number.parseFloat(rawVal.replace(",", "."));
    if (Number.isNaN(parsed)) {
      setVivaLecturerScore(0);
      return;
    }
    setVivaLecturerScore(
      Number(Math.max(0, Math.min(vivaMaxScore, parsed)).toFixed(2))
    );
  };

  // Cuộn mượt Bảng Chấm bên phải đến đúng khối tương ứng mà KHÔNG làm giật trang chính
  const scrollRightPanelTo = useCallback((targetKey: string) => {
    const container = panelScrollRef.current;
    if (!container) return;
    const domId = targetKey.startsWith("essay-")
      ? `grade-${targetKey}`
      : `grade-sec-${targetKey}`;
    const el =
      document.getElementById(domId) ||
      (targetKey.startsWith("essay-")
        ? document.getElementById("grade-sec-essay")
        : null);
    if (!el) return;
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const nextTop = container.scrollTop + (eRect.top - cRect.top) - 10;
    container.scrollTo({
      top: Math.max(0, nextTop),
      behavior: "smooth",
    });
  }, []);

  // Nhấn tab / câu hỏi trên Bảng Chấm -> cuộn cả cột trái lẫn bảng chấm tới đúng phần đó
  const handleJumpToPart = useCallback(
    (targetKey: string) => {
      manualJumpLockUntilRef.current = Date.now() + 700;
      setActiveSyncTarget(targetKey);
      scrollRightPanelTo(targetKey);

      if (targetKey === "feedback") return;

      const wantFilter: ReviewFilter = targetKey.startsWith("essay")
        ? "essay"
        : targetKey === "viva"
          ? "viva"
          : "objective";
      if (filter !== "all" && filter !== wantFilter) {
        setFilter("all");
      }

      const leftDomId = targetKey.startsWith("essay-")
        ? `left-${targetKey}`
        : `left-sec-${targetKey}`;
      window.setTimeout(() => {
        const leftEl =
          document.getElementById(leftDomId) ||
          (targetKey.startsWith("essay-")
            ? document.getElementById("left-sec-essay")
            : null);
        if (leftEl) {
          leftEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 40);
    },
    [filter, scrollRightPanelTo]
  );

  // Tự động nhận diện phần / câu tự luận giảng viên đang đọc bên trái và kéo Bảng Chấm theo
  useEffect(() => {
    if (isLoading || !submission) return;
    let rafId = 0;

    const computeActiveSection = () => {
      rafId = 0;
      if (Date.now() < manualJumpLockUntilRef.current) return;

      const anchorY = Math.min(260, window.innerHeight * 0.3);
      const candidates: Array<{ key: string; el: HTMLElement }> = [];

      const objEl = document.getElementById("left-sec-objective");
      if (objEl) candidates.push({ key: "objective", el: objEl });

      const vivaEl = document.getElementById("left-sec-viva");
      if (vivaEl) candidates.push({ key: "viva", el: vivaEl });

      let foundEssayItem = false;
      for (const eq of attemptEssays) {
        const eqEl = document.getElementById(`left-essay-${eq.number}`);
        if (eqEl) {
          foundEssayItem = true;
          candidates.push({ key: `essay-${eq.number}`, el: eqEl });
        }
      }
      if (!foundEssayItem) {
        const essayEl = document.getElementById("left-sec-essay");
        if (essayEl) candidates.push({ key: "essay", el: essayEl });
      }

      if (candidates.length === 0) return;

      let chosen = candidates[0].key;
      for (const item of candidates) {
        const rect = item.el.getBoundingClientRect();
        if (rect.top <= anchorY) {
          chosen = item.key;
        }
      }

      // Nếu cuộn sát đáy trang, giữ tiêu điểm ở câu cuối cùng
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        chosen = candidates[candidates.length - 1].key;
      }

      setActiveSyncTarget((prev) => {
        if (prev === chosen) return prev;
        if (!panelInteractingRef.current) {
          window.requestAnimationFrame(() => scrollRightPanelTo(chosen));
        }
        return chosen;
      });
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(computeActiveSection);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    computeActiveSection();

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [attemptEssays, filter, isLoading, scrollRightPanelTo, submission]);

  // Khi đổi bộ lọc trên đầu trang, kéo Bảng Chấm sang phần tương ứng ngay
  const handleChangeFilter = (nextFilter: ReviewFilter) => {
    setFilter(nextFilter);
    const target =
      nextFilter === "viva"
        ? "viva"
        : nextFilter === "essay"
          ? attemptEssays[0]
            ? `essay-${attemptEssays[0].number}`
            : "essay"
          : "objective";
    manualJumpLockUntilRef.current = Date.now() + 450;
    setActiveSyncTarget(target);
    window.setTimeout(() => scrollRightPanelTo(target), 60);
  };

  const handleFinalizeScore = async () => {
    if (!assignment || !examConfig || !submission || isFinalizing) return;
    setIsFinalizing(true);
    try {
      const aiEssayTotal = Number(
        Math.min(
          essayMaxScore,
          gradeItems.reduce(
            (acc, it) =>
              acc +
              (Number.isFinite(it.aiSuggestedScore) ? it.aiSuggestedScore : 0),
            0
          )
        ).toFixed(2)
      );
      const aiTotalScore = Number(
        Math.min(
          effectiveTotalMax,
          objectiveScore + aiSuggestedVivaScore + aiEssayTotal
        ).toFixed(2)
      );

      const details: SubmissionGradingDetails = {
        objectiveScore,
        objectiveMaxScore,
        vivaMaxScore,
        aiSuggestedVivaScore,
        vivaLecturerScore: clampedVivaScore,
        vivaAiRationale: vivaAiRationale.trim() || null,
        essayItems: gradeItems,
        aiEssayTotal,
        essayTotal: essayTotalScore,
        essayMaxScore,
        essayAndVivaTotal: Number(
          (clampedVivaScore + essayTotalScore).toFixed(2)
        ),
        essayAndVivaMaxScore: Number((vivaMaxScore + essayMaxScore).toFixed(2)),
        aiTotalScore,
        finalTotalScore,
        aiOverallFeedback: aiOverallFeedback.trim() || null,
        finalizedAt: new Date().toISOString(),
        finalizedBy: profile?.fullName ?? "Giảng viên",
      };

      const nextQuizData = quizData
        ? {
            ...quizData,
            interviewRecords: vivaRecords,
            essayAnswers,
            vivaUnderstandingPct: understandingPct,
            gradingDetails: details,
          }
        : null;

      const updatedSub = await submissionsService.update(submission.id, {
        score: finalTotalScore,
        feedback: feedbackDraft.trim(),
        interviewCompleted: true,
        interviewScore: clampedVivaScore,
        interviewAiFeedback: `Vấn đáp AI: ${clampedVivaScore}/${vivaMaxScore}đ • Hiểu bản chất: ${understandingPct}% (${vivaRecords.length} câu).`,
        essayScore: essayTotalScore,
        vivaUnderstandingPct: understandingPct,
        content: nextQuizData
          ? encodeQuizSubmissionContent(nextQuizData)
          : submission.content,
      });

      if (gradeItems.length > 0) {
        try {
          await essaySubmissionsService.saveLecturerGrades({
            submissionId: submission.id,
            essayQuestions: attemptEssays,
            essayAnswers,
            gradeItems,
          });
        } catch {
          // Bảng essay_submissions tuỳ chọn theo schema v8; điểm đã lưu an toàn trong submissions.content
        }
      }

      setSubmission(updatedSub);
      toast.showSuccess(
        `Đã xác nhận & chốt điểm ${finalTotalScore}/${effectiveTotalMax} cho ${submission.student?.fullName ?? "sinh viên"}!`
      );
    } catch (error) {
      toast.showError(
        `Không thể chốt điểm: ${extractErrorMessage(error)}`
      );
    } finally {
      setIsFinalizing(false);
    }
  };

  const openVivaReviewModal = (rec: InterviewQuestionRecord) => {
    setReviewRecord(rec);
    setIsCorrectDraft(rec.isCorrect ?? null);
    setExpectedDraft(rec.expectedAnswer ?? "");
    setLecturerNoteDraft(rec.lecturerFeedback ?? "");
  };

  const handleSaveVivaReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRecord || !submission) return;
    setIsSavingVivaReview(true);
    try {
      await interviewAnswersService.reviewAnswer({
        submissionId: submission.id,
        questionNumber: reviewRecord.number,
        questionText: reviewRecord.question,
        isCorrect: isCorrectDraft,
        expectedAnswer: expectedDraft.trim(),
        lecturerFeedback: lecturerNoteDraft.trim(),
      });
      setVivaRecords((prev) =>
        prev.map((r) =>
          r.number === reviewRecord.number
            ? {
                ...r,
                isCorrect: isCorrectDraft,
                rating:
                  isCorrectDraft === true
                    ? "dat"
                    : isCorrectDraft === false
                      ? "can_cai_thien"
                      : r.rating,
                expectedAnswer: expectedDraft.trim() || null,
                lecturerFeedback: lecturerNoteDraft.trim() || null,
              }
            : r
        )
      );
      setReviewRecord(null);
      toast.showSuccess("Đã lưu đánh giá câu vấn đáp.");
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSavingVivaReview(false);
    }
  };

  if (isLoading || !assignment || !examConfig || !submission) {
    return (
      <LecturerShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
        </div>
      </LecturerShell>
    );
  }

  const studentName = submission.student?.fullName ?? "Sinh viên";
  const studentCode = getStudentCodeText(submission.student);
  const focusViolations = quizData?.focusViolations ?? 0;
  const maxViolations = examConfig.maxFocusViolations ?? 3;
  const isFinalized = submission.score != null;

  const scCount = attemptQuestions.filter((q) => !isTrueFalseQuestion(q)).length;
  const tfCount = attemptQuestions.filter((q) => isTrueFalseQuestion(q)).length;
  const essayQuestions = attemptEssays;
  const essayAnswers = mergeEssayAnswers(
    sqlEssayAnswers,
    quizData?.essayAnswers ?? []
  );
  const confirmedEssays = essayAnswers.filter(
    (e) => e.ocrStatus === "confirmed"
  ).length;
  const vivaTotal = Math.max(attemptQuestions.length, vivaRecords.length);

  const courseName = classModel?.course?.name ? ` (${classModel.course.name})` : "";
  const topSubtitle = `Không gian giảng dạy & chấm điểm · Lớp ${classModel?.name ?? ""}${courseName}`;

  const showObjective = filter === "all" || filter === "objective";
  const showViva = filter === "all" || filter === "viva";
  const showEssay =
    (filter === "all" || filter === "essay") && essayQuestions.length > 0;

  return (
    <LecturerShell
      onRefresh={() => void loadData()}
      isRefreshing={isLoading}
      headerSubtitle={topSubtitle}
      headerExtra={
        <span
          className={`hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold sm:inline-flex ${
            focusViolations === 0
              ? "border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
              : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
          }`}
        >
          {focusViolations === 0 ? (
            <ShieldCheck className="h-3.5 w-3.5" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          Thi Tập trung · {focusViolations}/{maxViolations} vi phạm
        </span>
      }
    >
      <div className="space-y-5">
        {/* Header & Filter Pills */}
        <div>
          <Link
            href={`/gv/lop/${classId}/bai-tap/${assignmentId}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách bài nộp
          </Link>

          <h1 className="mt-2 text-xl font-extrabold tracking-tight text-[#111827] sm:text-2xl">
            Chi tiết bài làm &amp; Chốt điểm — Sinh viên: {studentName} (MSSV:{" "}
            {studentCode})
          </h1>

          <p className="mt-1 text-xs text-[#6B7280] sm:text-sm">
            {assignment.title} · Nộp bài lúc{" "}
            {formatDateTimeVi(submission.submittedAt)} · Trạng thái:{" "}
            <strong
              className={isFinalized ? "text-[#15803D]" : "text-[#B45309]"}
            >
              {isFinalized ? "Đã chốt điểm" : "Chờ giảng viên chốt điểm"}
            </strong>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <FilterPill
              active={filter === "all"}
              onClick={() => handleChangeFilter("all")}
              label="Tất cả bài làm"
            />
            {attemptQuestions.length > 0 && (
              <FilterPill
                active={filter === "objective"}
                onClick={() => handleChangeFilter("objective")}
                label={`${scCount} TN & ${tfCount} Đ/S`}
              />
            )}
            <FilterPill
              active={filter === "viva"}
              onClick={() => handleChangeFilter("viva")}
              label="Vấn đáp AI"
            />
            {essayQuestions.length > 0 && (
              <FilterPill
                active={filter === "essay"}
                onClick={() => handleChangeFilter("essay")}
                label={`${essayQuestions.length} Câu Tự luận`}
              />
            )}
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid items-start gap-6 xl:grid-cols-[1fr_400px]">
          {/* Left Column: 3 Evidence Cards */}
          <div className="space-y-5">
            {/* Section 1: Objective Auto-Graded Results */}
            {showObjective && attemptQuestions.length > 0 && detailedEval && (
              <section
                id="left-sec-objective"
                className="scroll-mt-24 rounded-2xl border border-[#E2E8E4] bg-white p-5 shadow-[0_1px_3px_rgba(16,24,40,0.03)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-extrabold text-[#111827]">
                    1. Trắc nghiệm &amp; Đúng/Sai
                  </h2>
                  <span className="rounded-lg border border-[#B7D8BA] bg-[#EDF6ED] px-3 py-1 text-xs font-extrabold text-[#15803D]">
                    {fmtPts(objectiveScore)} / {fmtPts(objectiveMaxScore)} điểm
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {detailedEval.items.map((item) => {
                    const isSelectedTile =
                      selectedObjectiveNum === item.questionNumber;
                    const tileStyle =
                      item.status === "correct"
                        ? "border-[#B7D8BA] bg-[#EDF6ED] text-[#15803D]"
                        : item.status === "partial"
                          ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                          : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]";

                    const symbol =
                      item.status === "correct"
                        ? "✓"
                        : item.status === "partial"
                          ? "~"
                          : "✕";

                    return (
                      <button
                        key={item.questionNumber}
                        type="button"
                        onClick={() =>
                          setSelectedObjectiveNum((prev) =>
                            prev === item.questionNumber
                              ? null
                              : item.questionNumber
                          )
                        }
                        className={`rounded-xl border px-2.5 py-2.5 text-center transition hover:brightness-95 ${tileStyle} ${
                          isSelectedTile ? "ring-2 ring-[#1B3B2E]" : ""
                        }`}
                      >
                        <p className="text-xs font-extrabold text-[#111827]">
                          Câu {item.displayNumber} (
                          {item.type === "trueFalse" ? "Đ/S" : "TN"})
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold">
                          {symbol} {fmtPts(item.earnedPoints)}/
                          {fmtPts(item.maxPoints)}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAllObjectiveCards((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1B3B2E] hover:underline"
                  >
                    {showAllObjectiveCards ? (
                      <>
                        Thu gọn chi tiết <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Xem toàn bộ đề đã làm{" "}
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {!showAllObjectiveCards &&
                  selectedObjectiveNum != null &&
                  quizData &&
                  (() => {
                    const idx = attemptQuestions.findIndex(
                      (q) => q.number === selectedObjectiveNum
                    );
                    if (idx < 0) return null;
                    const q = attemptQuestions[idx];
                    return (
                      <div className="mt-3.5 border-t border-[#E5EAE7] pt-3.5">
                        <ExamQuestionReviewCard
                          question={q}
                          displayNumber={idx + 1}
                          selectedLabel={quizData.answers[String(q.number)]}
                          trueFalseSelections={
                            quizData.trueFalseAnswers[String(q.number)]
                          }
                          viewerRole="lecturer"
                        />
                      </div>
                    );
                  })()}

                {showAllObjectiveCards && quizData && (
                  <div className="mt-4 space-y-3 border-t border-[#E5EAE7] pt-4">
                    {attemptQuestions.map((q, idx) => (
                      <ExamQuestionReviewCard
                        key={`${q.number}-${idx}`}
                        question={q}
                        displayNumber={idx + 1}
                        selectedLabel={quizData.answers[String(q.number)]}
                        trueFalseSelections={
                          quizData.trueFalseAnswers[String(q.number)]
                        }
                        viewerRole="lecturer"
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Section 2: AI Viva History (HIỂN THỊ TRỰC TIẾP CÂU TRẢ LỜI CỦA SINH VIÊN) */}
            {showViva && (
              <section
                id="left-sec-viva"
                className="scroll-mt-24 rounded-2xl border border-[#E2E8E4] bg-white p-5 shadow-[0_1px_3px_rgba(16,24,40,0.03)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-extrabold text-[#111827]">
                    2. Vấn đáp
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowVivaDetails((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1B3B2E] hover:underline"
                  >
                    {showVivaDetails ? (
                      <>
                        Thu gọn chi tiết <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Xem chi tiết <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {showVivaDetails &&
                  (vivaRecords.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-[#E5EAE7] bg-[#F9FAF9] p-4 text-xs text-[#6B7280]">
                    Chưa ghi nhận câu trả lời vấn đáp chi tiết cho bài nộp này.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {vivaRecords.map((rec) => {
                      const ratingLabel = getInterviewRatingLabel(
                        rec.rating,
                        rec.isCorrect
                      );
                      const isWeak =
                        rec.rating === "can_cai_thien" ||
                        rec.isCorrect === false;
                      const isPartial = rec.rating === "kha";

                      const badgeCls = isWeak
                        ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                        : isPartial
                          ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                          : "border-[#B7D8BA] bg-[#EDF6ED] text-[#15803D]";

                      return (
                        <div
                          key={rec.number}
                          className={`rounded-xl border p-4 ${
                            isWeak || isPartial
                              ? "border-[#FDE68A] bg-[#FFFBEB]/60"
                              : "border-[#E5EAE7] bg-[#FAFBF9]"
                          }`}
                        >
                          {/* Câu hỏi của AI + Nhãn đánh giá + Nút nhận xét */}
                          <div className="flex flex-wrap items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1 text-[13px] leading-relaxed text-[#111827]">
                              <strong className="font-extrabold text-[#1B3B2E]">
                                Hỏi {rec.number}
                                {rec.topic &&
                                rec.topic.trim().toLowerCase() !==
                                  "tự luận viết tay"
                                  ? ` (${rec.topic})`
                                  : ""}
                                :
                              </strong>{" "}
                              <LatexText text={rec.question} />
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold ${badgeCls}`}
                              >
                                {ratingLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => openVivaReviewModal(rec)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8E4] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
                              >
                                <MessageSquare className="h-3 w-3" />
                                Nhận xét
                              </button>
                            </div>
                          </div>

                          {/* Nếu câu Đúng/Sai chuyển sang tự luận -> hiện đầy đủ 4 ý mệnh đề */}
                          {rec.subStatements && rec.subStatements.length > 0 && (
                            <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFDF5] p-3">
                              <p className="text-[11px] font-bold text-[#92400E]">
                                Tự luận {rec.subStatements.length} ý (từ câu Đúng/Sai):
                              </p>
                              {rec.subStatements.map((st) => (
                                <div
                                  key={st.label}
                                  className="flex items-start gap-2 text-xs text-[#111827]"
                                >
                                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FEF3C7] text-[10.5px] font-extrabold text-[#92400E]">
                                    {st.label}
                                  </span>
                                  <div className="min-w-0 flex-1 leading-snug">
                                    <LatexText text={st.text} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Câu trả lời của Sinh viên:
                              - Nếu là câu sai chuyển Tự luận viết tay (có ảnh hoặc mode = convert_essay): hiển thị song song Ảnh viết tay nhiều trang & Bản đọc OCR
                              - Nếu là câu đúng hỏi lại/thay số: hiển thị câu trả lời trắc nghiệm/Đ-S */}
                          {rec.mode === "convert_essay" ||
                          (rec.images && rec.images.length > 0) ? (
                            <div className="mt-2.5 grid gap-3 md:grid-cols-2">
                              <div className="flex flex-col rounded-xl border border-[#E2E8E4] bg-white p-3">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#6B7280]">
                                    Ảnh bài viết tay ({rec.images?.length ?? 0} ảnh)
                                  </span>
                                </div>
                                {rec.images && rec.images.length > 0 ? (
                                  <div
                                    className={`grid gap-2 ${
                                      rec.images.length > 1
                                        ? "grid-cols-2"
                                        : "grid-cols-1"
                                    }`}
                                  >
                                    {rec.images.map((img, imgIdx) => (
                                      <button
                                        key={img.id || imgIdx}
                                        type="button"
                                        onClick={() =>
                                          setLightboxImage({
                                            url: img.imageUrl,
                                            title: `Vấn đáp Câu ${rec.number} — Ảnh ${imgIdx + 1} (${studentName})`,
                                          })
                                        }
                                        className="group relative overflow-hidden rounded-lg border border-[#DCE4DF] bg-[#FAFBF9] text-left"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={img.imageUrl}
                                          alt={`Vấn đáp Câu ${rec.number} - Ảnh ${imgIdx + 1}`}
                                          className="max-h-44 w-full bg-white object-contain"
                                        />
                                        <span className="absolute top-1.5 left-1.5 rounded bg-[#1B3B2E]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                          Ảnh {imgIdx + 1}
                                        </span>
                                        <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-md bg-[#111827]/75 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-90 transition group-hover:bg-[#1B3B2E]">
                                          <ZoomIn className="h-2.5 w-2.5" />
                                          Phóng to
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#D1D5DB] bg-[#FAFBF9] p-4 text-center text-[11px] text-[#9CA3AF]">
                                    <ImageOff className="h-4 w-4" />
                                    <span>Sinh viên chưa tải ảnh viết tay</span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col rounded-xl border border-[#C8DEC1] bg-[#EDF6ED]/40 p-3">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-[#15803D]">
                                    {rec.studentEditedOcr
                                      ? "Bản đọc OCR (SV đã chỉnh sửa)"
                                      : "Bản đọc công thức (OCR / LaTeX)"}
                                  </span>
                                  {rec.ocrConfidence != null && (
                                    <span className="text-[10.5px] font-semibold text-[#6B7280]">
                                      OCR {rec.ocrConfidence}%
                                    </span>
                                  )}
                                </div>
                                <div className="flex-1 rounded-lg border border-[#E5EAE7] bg-white p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#111827]">
                                  {(rec.ocrText || rec.studentAnswer)?.trim() ||
                                    "(Chưa có nội dung bản đọc OCR)"}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-2.5 space-y-2">
                              {(() => {
                                const srcIdx = rec.sourceQuestions?.[0];
                                const srcQ =
                                  srcIdx != null
                                    ? attemptQuestions[srcIdx - 1]
                                    : undefined;
                                if (!srcQ || srcQ.options.length === 0) {
                                  return null;
                                }
                                return (
                                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                    {srcQ.options.map((opt) => (
                                      <div
                                        key={opt.label}
                                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                          opt.isCorrect
                                            ? "border-[#86EFAC] bg-[#EDF6ED] font-semibold text-[#14532D]"
                                            : "border-[#E5E7EB] bg-white text-[#374151]"
                                        }`}
                                      >
                                        <span className="font-extrabold">
                                          {opt.label}.
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <LatexText text={opt.text} />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}
                              <div className="rounded-xl border border-[#C8DEC1] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#111827]">
                                <span className="font-extrabold text-[#1B3B2E]">
                                  Sinh viên trả lời:
                                </span>{" "}
                                {rec.studentAnswer?.trim() ? (
                                  <span className="whitespace-pre-wrap">
                                    <LatexText text={rec.studentAnswer.trim()} />
                                  </span>
                                ) : (
                                  <span className="italic text-[#9CA3AF]">
                                    (Sinh viên chưa nhập câu trả lời)
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Nhận xét của AI & Giảng viên */}
                          {rec.aiFeedback && (
                            <p className="mt-2 text-xs leading-relaxed text-[#50635D]">
                              <strong className="text-[#374151]">
                                AI nhận xét:
                              </strong>{" "}
                              {rec.aiFeedback}
                            </p>
                          )}

                          {rec.expectedAnswer && (
                            <p className="mt-1 text-[11.5px] leading-relaxed text-[#6B7280]">
                              <strong>Gợi ý chuẩn:</strong>{" "}
                              <LatexText text={rec.expectedAnswer} />
                            </p>
                          )}

                          {rec.lecturerFeedback && (
                            <p className="mt-1.5 rounded-lg bg-[#EDF6ED] px-2.5 py-1.5 text-xs font-semibold text-[#1B3B2E]">
                              Nhận xét Giảng viên: {rec.lecturerFeedback}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </section>
            )}

            {/* Section 3: Side-by-Side Original Image vs OCR Formula */}
            {showEssay && (
              <section
                id="left-sec-essay"
                className="scroll-mt-24 rounded-2xl border border-[#E2E8E4] bg-white p-5 shadow-[0_1px_3px_rgba(16,24,40,0.03)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-extrabold text-[#111827]">
                    3. Bài làm {essayQuestions.length} câu Tự luận (Song song
                    Ảnh gốc &amp; Bản đọc OCR)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowEssayDetails((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1B3B2E] hover:underline"
                  >
                    {showEssayDetails ? (
                      <>
                        Thu gọn chi tiết <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Xem chi tiết <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {showEssayDetails && (
                  <div className="mt-4 space-y-5">
                  {essayQuestions.map((eq, idx) => {
                    const displayNum = attemptQuestions.length + idx + 1;
                    const ans = essayAnswers.find(
                      (a) => a.questionNumber === eq.number
                    );
                    const gradeItem = gradeItems.find(
                      (g) => g.questionNumber === eq.number
                    );
                    const hasDeduction =
                      gradeItem != null &&
                      gradeItem.lecturerScore < gradeItem.maxPoints;
                    const isFlagged =
                      Boolean(ans?.studentEditedOcr) || hasDeduction;

                    return (
                      <div
                        key={eq.number}
                        id={`left-essay-${eq.number}`}
                        className="scroll-mt-24 border-t border-[#E5EAE7] pt-4 first:border-t-0 first:pt-0"
                      >
                        <div
                          className={`text-sm font-extrabold ${
                            isFlagged ? "text-[#B45309]" : "text-[#111827]"
                          }`}
                        >
                          <span>
                            Câu {displayNum} ·{" "}
                          </span>
                          <LatexText text={eq.question} />
                        </div>

                        <div className="mt-3 grid gap-3.5 md:grid-cols-2">
                          {(() => {
                            const ansImages = getEssayItemImages(ans);
                            return (
                              <div className="flex flex-col rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#6B7280]">
                                    Ảnh bài viết tay gốc ({ansImages.length} ảnh)
                                  </span>
                                </div>

                                {ansImages.length > 0 ? (
                                  <div
                                    className={`grid flex-1 gap-2 ${
                                      ansImages.length > 1
                                        ? "grid-cols-2"
                                        : "grid-cols-1"
                                    }`}
                                  >
                                    {ansImages.map((img, imgIdx) => (
                                      <button
                                        key={img.id || imgIdx}
                                        type="button"
                                        onClick={() =>
                                          setLightboxImage({
                                            url: img.imageUrl,
                                            title: `Ảnh viết tay gốc — Câu ${displayNum} · Ảnh ${imgIdx + 1} (${studentName})`,
                                          })
                                        }
                                        className="group relative overflow-hidden rounded-lg border border-[#DCE4DF] bg-white text-left"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={img.imageUrl}
                                          alt={`Bài viết tay Câu ${displayNum} - Ảnh ${imgIdx + 1}`}
                                          className="max-h-52 w-full bg-white object-contain"
                                        />
                                        {ansImages.length > 1 && (
                                          <span className="absolute top-1.5 left-1.5 rounded bg-[#1B3B2E]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                            Ảnh {imgIdx + 1}
                                          </span>
                                        )}
                                        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-[#111827]/75 px-2 py-1 text-[11px] font-bold text-white opacity-90 transition group-hover:bg-[#1B3B2E]">
                                          <ZoomIn className="h-3 w-3" />
                                          Phóng to
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D1D5DB] bg-white p-6 text-center text-xs text-[#9CA3AF]">
                                    <ImageOff className="h-5 w-5" />
                                    <span>Sinh viên chưa tải ảnh viết tay</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          <div
                            className={`flex flex-col rounded-xl border p-3.5 ${
                              isFlagged
                                ? "border-[#FDE68A] bg-[#FFFBEB]/70"
                                : "border-[#C8DEC1] bg-[#EDF6ED]/50"
                            }`}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-extrabold ${
                                  isFlagged
                                    ? "text-[#B45309]"
                                    : "text-[#15803D]"
                                }`}
                              >
                                {ans?.studentEditedOcr
                                  ? "Bản đọc công thức (SV đã sửa dấu)"
                                  : "Bản đọc công thức (Đã chuẩn hóa)"}
                              </span>
                              {ans?.ocrConfidence != null && (
                                <span className="text-[10.5px] font-semibold text-[#6B7280]">
                                  OCR {ans.ocrConfidence}%
                                </span>
                              )}
                            </div>

                            <div className="flex-1 rounded-lg border border-[#E5EAE7] bg-white p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#111827]">
                              {ans?.ocrText?.trim() ||
                                "(Chưa có nội dung bản đọc OCR)"}
                            </div>

                            {gradeItem && (
                              <p
                                className={`mt-2 text-[11.5px] leading-relaxed ${
                                  hasDeduction
                                    ? "font-semibold text-[#B45309]"
                                    : "text-[#50635D]"
                                }`}
                              >
                                {gradeItem.aiRationale}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Column: Viewport-Locked Auto-Sync Grading Panel */}
          <aside
            className="xl:sticky xl:top-20 xl:self-start"
            onMouseEnter={() => {
              panelInteractingRef.current = true;
            }}
            onMouseLeave={() => {
              panelInteractingRef.current = false;
            }}
            onFocusCapture={() => {
              panelInteractingRef.current = true;
            }}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                panelInteractingRef.current = false;
              }
            }}
          >
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white shadow-[0_2px_12px_rgba(16,24,40,0.05)] xl:max-h-[calc(100vh-6rem)]">
              {/* Pinned Top Header + Sync Navigation Tabs */}
              <div className="shrink-0 border-b border-[#EDF1EE] bg-white px-4 pt-4 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-extrabold text-[#111827]">
                    Bảng Chấm &amp; Chốt điểm
                  </h2>
                  <button
                    type="button"
                    disabled={
                      isRunningAiGrade ||
                      (essayQuestions.length === 0 && vivaMaxScore <= 0)
                    }
                    onClick={() =>
                      void runAiGradingSuggestion({
                        studentName,
                        assignmentTitle: assignment.title,
                        objectiveScore,
                        objectiveMaxScore,
                        vivaMaxScore,
                        essayMaxScore,
                        objectiveQuestionCount: attemptQuestions.length,
                        config: examConfig,
                        sub: submission,
                        records: vivaRecords,
                        essaysOverride: essayAnswers,
                        preserveFeedback: false,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] transition hover:bg-[#DBEAFE] disabled:opacity-50"
                    title="Chạy lại phân tích gợi ý điểm bằng AI"
                  >
                    {isRunningAiGrade ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    AI Hỗ trợ chấm
                  </button>
                </div>

                {/* Quick-Jump & Auto-Sync Indicator Tabs */}
                <div className="mt-2.5 flex gap-1 rounded-xl bg-[#F4F6F4] p-1 text-[11px] font-bold">
                  {attemptQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleJumpToPart("objective")}
                      className={`flex-1 rounded-lg px-2 py-1.5 transition ${
                        activeSyncTarget === "objective"
                          ? "bg-white text-[#1B3B2E] shadow-xs"
                          : "text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      1. TN/ĐS
                    </button>
                  )}
                  {vivaMaxScore > 0 && (
                    <button
                      type="button"
                      onClick={() => handleJumpToPart("viva")}
                      className={`flex-1 rounded-lg px-2 py-1.5 transition ${
                        activeSyncTarget === "viva"
                          ? "bg-white text-[#1B3B2E] shadow-xs"
                          : "text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      2. Vấn đáp
                    </button>
                  )}
                  {essayQuestions.length > 0 && essayMaxScore > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleJumpToPart(
                          essayQuestions[0]
                            ? `essay-${essayQuestions[0].number}`
                            : "essay"
                        )
                      }
                      className={`flex-1 rounded-lg px-2 py-1.5 transition ${
                        activeSyncTarget.startsWith("essay")
                          ? "bg-white text-[#1B3B2E] shadow-xs"
                          : "text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      3. Tự luận
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleJumpToPart("feedback")}
                    className={`flex-1 rounded-lg px-2 py-1.5 transition ${
                      activeSyncTarget === "feedback"
                        ? "bg-white text-[#1B3B2E] shadow-xs"
                        : "text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    Nhận xét
                  </button>
                </div>
              </div>

              {/* Independently Scrollable Grading Body (Auto-syncs with Left Column!) */}
              <div
                ref={panelScrollRef}
                className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5"
              >
                {/* PHẦN 1: TRẮC NGHIỆM & ĐÚNG/SAI */}
                {attemptQuestions.length > 0 && (
                  <div id="grade-sec-objective">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        PHẦN 1 · TRẮC NGHIỆM &amp; Đ/S ({fmtPts(objectiveMaxScore)}đ)
                      </p>
                      {activeSyncTarget === "objective" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF6ED] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                          Đang xem
                        </span>
                      )}
                    </div>
                    <div
                      onClick={() => handleJumpToPart("objective")}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        activeSyncTarget === "objective"
                          ? "border-[#1B3B2E] bg-[#EDF6ED] ring-2 ring-[#1B3B2E]/15"
                          : "border-[#B7D8BA] bg-[#EDF6ED]/70 hover:border-[#1B3B2E]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-extrabold text-[#111827]">
                            Phần tự động ({scCount} TN + {tfCount} Đ/S)
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-[#50635D]">
                            Hệ thống đã khóa đáp án
                          </p>
                        </div>
                        <p className="shrink-0 text-lg font-extrabold text-[#15803D]">
                          {fmtPts(objectiveScore)}/{fmtPts(objectiveMaxScore)}đ
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* PHẦN 2: VẤN ĐÁP AI */}
                {vivaMaxScore > 0 && (
                  <div id="grade-sec-viva">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        PHẦN 2 · VẤN ĐÁP AI ({fmtPts(vivaMaxScore)}đ)
                      </p>
                      {activeSyncTarget === "viva" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                          Đang xem
                        </span>
                      )}
                    </div>
                    <div
                      className={`rounded-xl border p-3.5 transition ${
                        activeSyncTarget === "viva"
                          ? "border-[#1B3B2E] bg-[#F5F9FF] ring-2 ring-[#1B3B2E]/15"
                          : clampedVivaScore < vivaMaxScore
                            ? "border-[#BFDBFE] bg-[#F5F9FF]/70"
                            : "border-[#C8DEC1] bg-[#EDF6ED]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleJumpToPart("viva")}
                          className="min-w-0 text-left"
                        >
                          <p className="text-xs font-extrabold text-[#111827] hover:text-[#1B3B2E]">
                            Vấn đáp AI ({vivaRecords.length}/{vivaTotal} câu)
                          </p>
                          <span className="mt-1 inline-block rounded-md bg-[#EFF6FF] px-2 py-0.5 text-[10.5px] font-bold text-[#1D4ED8]">
                            AI gợi ý: {fmtPts(aiSuggestedVivaScore)}/
                            {fmtPts(vivaMaxScore)}đ · {understandingPct}%
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <ResponsiveScoreInput
                            value={clampedVivaScore}
                            max={vivaMaxScore}
                            onChange={handleUpdateVivaScore}
                            ariaLabel="Điểm Vấn đáp AI"
                          />
                          <span className="text-xs font-semibold text-[#6B7280]">
                            / {fmtPts(vivaMaxScore)}đ
                          </span>
                        </div>
                      </div>

                      {vivaAiRationale && (
                        <p className="mt-2 text-[11.5px] leading-relaxed text-[#374151]">
                          {vivaAiRationale}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* PHẦN 3: TỰ LUẬN */}
                {essayQuestions.length > 0 && essayMaxScore > 0 && (
                  <div id="grade-sec-essay" className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold tracking-wider text-[#50635D] uppercase">
                        PHẦN 3 · TỰ LUẬN ({essayQuestions.length} CÂU ·{" "}
                        {fmtPts(essayMaxScore)}đ)
                      </p>
                      {activeSyncTarget.startsWith("essay") && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                          Đang xem
                        </span>
                      )}
                    </div>

                    {isRunningAiGrade && gradeItems.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8E4] bg-[#F9FAF9] p-5 text-xs font-semibold text-[#50635D]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#1B3B2E]" />
                        AI đang chấm gợi ý phần Tự luận...
                      </div>
                    ) : (
                      gradeItems.map((item) => {
                        const isDeducted = item.lecturerScore < item.maxPoints;
                        const isThisEssayActive =
                          activeSyncTarget === `essay-${item.questionNumber}`;
                        return (
                          <div
                            key={item.questionNumber}
                            id={`grade-essay-${item.questionNumber}`}
                            className={`rounded-xl border p-3 transition ${
                              isThisEssayActive
                                ? "border-[#1B3B2E] bg-[#FFFDF4] ring-2 ring-[#1B3B2E]/15"
                                : isDeducted
                                  ? "border-[#FDE68A] bg-[#FFFBEB]/80"
                                  : "border-[#E2E8E4] bg-[#FAFBF9]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleJumpToPart(
                                    `essay-${item.questionNumber}`
                                  )
                                }
                                className="min-w-0 text-left"
                                title="Bấm để cuộn tới ảnh & bản đọc OCR của câu này"
                              >
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-extrabold text-[#111827] hover:text-[#1B3B2E]">
                                    {item.label}
                                  </p>
                                </div>
                                <span
                                  className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[10.5px] font-bold ${
                                    item.aiSuggestedScore < item.maxPoints
                                      ? "bg-[#FEF3C7] text-[#B45309]"
                                      : "bg-[#EFF6FF] text-[#1D4ED8]"
                                  }`}
                                >
                                  AI gợi ý: {fmtPts(item.aiSuggestedScore)}/
                                  {fmtPts(item.maxPoints)}đ
                                </span>
                              </button>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <ResponsiveScoreInput
                                  value={item.lecturerScore}
                                  max={item.maxPoints}
                                  onChange={(val) =>
                                    handleUpdateEssayItemScore(
                                      item.questionNumber,
                                      val
                                    )
                                  }
                                  ariaLabel={`Điểm ${item.label}`}
                                />
                                <span className="text-xs font-semibold text-[#6B7280]">
                                  / {fmtPts(item.maxPoints)}đ
                                </span>
                              </div>
                            </div>

                            <p
                              className={`mt-2 text-[11px] leading-relaxed ${
                                isDeducted ? "text-[#92400E]" : "text-[#50635D]"
                              }`}
                            >
                              {item.aiRationale}
                            </p>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* NHẬN XÉT AI & GIẢNG VIÊN */}
                <div id="grade-sec-feedback" className="space-y-3 pt-1">
                  {aiOverallFeedback.trim() && (
                    <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/70 p-3 text-xs leading-relaxed text-[#1E3A8A]">
                      <p className="mb-1 flex items-center gap-1.5 font-extrabold text-[#1D4ED8]">
                        <Sparkles className="h-3.5 w-3.5" />
                        Nhận xét của AI
                      </p>
                      <p>{aiOverallFeedback.trim()}</p>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-extrabold text-[#111827]">
                      Nhận xét của Giảng viên gửi Sinh viên
                    </label>
                    <textarea
                      rows={3}
                      value={feedbackDraft}
                      onChange={(e) => setFeedbackDraft(e.target.value)}
                      placeholder="Nhập nhận xét riêng của Giảng viên cho sinh viên..."
                      className="w-full rounded-xl border border-[#CFD8D3] bg-[#FAFBF9] p-3 text-xs leading-relaxed text-[#111827] outline-none focus:border-[#1B3B2E] focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Pinned Bottom Summary & Finalize Bar (Luôn hiển thị sẵn sàng chốt điểm!) */}
              <div className="shrink-0 border-t border-[#C8DEC1] bg-[#EDF6ED] px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-semibold text-[#374151]">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    {attemptQuestions.length > 0 && (
                      <span>
                        TN/ĐS:{" "}
                        <strong className="text-[#111827]">
                          {fmtPts(objectiveScore)}/{fmtPts(objectiveMaxScore)}
                        </strong>
                      </span>
                    )}
                    {vivaMaxScore > 0 && (
                      <span>
                        Vấn đáp:{" "}
                        <strong className="text-[#111827]">
                          {fmtPts(clampedVivaScore)}/{fmtPts(vivaMaxScore)}
                        </strong>
                      </span>
                    )}
                    {essayQuestions.length > 0 && essayMaxScore > 0 && (
                      <span>
                        Tự luận:{" "}
                        <strong className="text-[#111827]">
                          {fmtPts(essayTotalScore)}/{fmtPts(essayMaxScore)}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold text-[#50635D]">
                      Tổng điểm cuối cùng
                    </p>
                    <p className="text-xl font-extrabold tracking-tight text-[#1B3B2E]">
                      {fmtPts(finalTotalScore)}{" "}
                      <span className="text-xs font-bold text-[#50635D]">
                        / {fmtPts(effectiveTotalMax)}đ
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isFinalizing}
                    onClick={() => void handleFinalizeScore()}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 text-xs font-extrabold text-white transition hover:bg-[#142D23] disabled:opacity-60 sm:text-sm"
                  >
                    {isFinalizing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {isFinalized ? "Chốt lại điểm" : "Xác nhận & Chốt điểm"}
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Lightbox Image Zoom Modal */}
      <Modal
        open={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        title={lightboxImage?.title ?? "Ảnh bài làm gốc"}
        maxWidthClass="max-w-4xl"
      >
        {lightboxImage && (
          <div className="overflow-hidden rounded-xl border border-[#E2E8E4] bg-[#F9FAF9]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              className="max-h-[75vh] w-full object-contain"
            />
          </div>
        )}
      </Modal>

      {/* Review Single Viva Turn Modal */}
      <Modal
        open={Boolean(reviewRecord)}
        onClose={() => setReviewRecord(null)}
        title={
          reviewRecord
            ? `Đánh giá câu vấn đáp ${reviewRecord.number}`
            : "Đánh giá"
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewRecord(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="lecturer-viva-review-form"
              disabled={isSavingVivaReview}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {isSavingVivaReview && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Lưu đánh giá
            </button>
          </>
        }
      >
        {reviewRecord && (
          <form
            id="lecturer-viva-review-form"
            onSubmit={(e) => void handleSaveVivaReview(e)}
            className="space-y-4"
          >
            <div className="text-sm font-semibold text-[#111827]">
              <LatexText text={reviewRecord.question} />
            </div>
            <div className="rounded-xl border border-[#C8DEC1] bg-[#EDF6ED]/60 p-3 text-xs text-[#111827]">
              <strong className="text-[#1B3B2E]">Sinh viên trả lời:</strong>{" "}
              {reviewRecord.studentAnswer?.trim() ? (
                <LatexText text={reviewRecord.studentAnswer.trim()} />
              ) : (
                "(Trống)"
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsCorrectDraft(true)}
                className={`inline-flex items-center gap-1 rounded-xl border px-4 py-2 text-xs font-bold transition ${
                  isCorrectDraft === true
                    ? "border-[#16A34A] bg-[#16A34A] text-white"
                    : "border-[#E2E8E4] bg-white text-[#111827]"
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                Đạt
              </button>
              <button
                type="button"
                onClick={() => setIsCorrectDraft(false)}
                className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                  isCorrectDraft === false
                    ? "border-[#DC2626] bg-[#DC2626] text-white"
                    : "border-[#E2E8E4] bg-white text-[#111827]"
                }`}
              >
                Chưa đạt
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Đáp án / Gợi ý chuẩn
              </label>
              <textarea
                rows={2}
                value={expectedDraft}
                onChange={(e) => setExpectedDraft(e.target.value)}
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#111827]">
                Nhận xét của Giảng viên
              </label>
              <textarea
                rows={2}
                value={lecturerNoteDraft}
                onChange={(e) => setLecturerNoteDraft(e.target.value)}
                className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E]"
              />
            </div>
          </form>
        )}
      </Modal>
    </LecturerShell>
  );
}

function FilterPill({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
        active
          ? "border-[#1B3B2E] bg-[#1B3B2E] text-white"
          : "border-[#E2E8E4] bg-white text-[#374151] hover:border-[#1B3B2E] hover:bg-[#EDF6ED]"
      }`}
    >
      {label}
    </button>
  );
}
