"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  FileText,
  HelpCircle,
  ListOrdered,
  Loader2,
  PlusSquare,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Upload,
} from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import { Modal } from "@/components/ui/Modal";
import { LatexText } from "@/components/ui/LatexText";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { ExamQuestionReviewCard } from "@/components/exam/ExamQuestionReviewCard";
import {
  type AssignmentModel,
  type SubmissionModel,
  getStudentCodeText,
} from "@/lib/models/domain";
import {
  type AssignmentExamConfig,
  type EssayQuestion,
  type ExamQuestion,
  SUBMIT_REASON_LEFT_SCREEN,
  applyEqualPointsToEssays,
  encodeAssignmentQuestions,
  encodeExamDescription,
  evaluateQuizSubmission,
  getEffectiveDistribution,
  getEffectiveEssayCount,
  getExamScoreAllocation,
  getExamWindowStatusAt,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveEssaysForSubmission,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import {
  parseExamFromDocx,
  renumberEssayQuestions,
  renumberExamQuestions,
} from "@/lib/parsers/docx-parser";
import {
  extractErrorMessage,
  formatDateTimeVi,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from "@/lib/utils/format";

const PRESET_MINUTES = [15, 30, 45, 60, 90];

function parseValidCount(
  rawStr: string,
  maxPool: number,
  isRequired: boolean
): number | null {
  const trimmed = rawStr.trim();
  if (trimmed === "") {
    return isRequired ? null : 0;
  }
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const num = Number.parseInt(trimmed, 10);
  if (num < 0 || num > maxPool) {
    return null;
  }
  return num;
}

function parseValidScore(rawStr: string, isActive: boolean): number | null {
  if (!isActive) return 0;
  const normalized = rawStr.trim().replace(",", ".");
  if (normalized === "" || !/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const num = Number.parseFloat(normalized);
  if (Number.isNaN(num) || num < 0) {
    return null;
  }
  return num;
}

export default function LecturerAssignmentDetailPage() {
  const params = useParams<{ classId: string; assignmentId: string }>();
  const { classId, assignmentId } = params;
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<"exam" | "submissions" | "ai">(
    "exam"
  );
  const [assignment, setAssignment] = useState<AssignmentModel | null>(null);
  const [examConfig, setExamConfig] = useState<AssignmentExamConfig | null>(
    null
  );
  const [submissions, setSubmissions] = useState<SubmissionModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Exam config draft states
  const [openAtStr, setOpenAtStr] = useState("");
  const [closeAtStr, setCloseAtStr] = useState("");
  const [durationStr, setDurationStr] = useState("45");
  const [scCountStr, setScCountStr] = useState("");
  const [tfCountStr, setTfCountStr] = useState("");
  const [essayCountStr, setEssayCountStr] = useState("");
  const [objScoreStr, setObjScoreStr] = useState("");
  const [vivaScoreStr, setVivaScoreStr] = useState("");
  const [essayScoreStr, setEssayScoreStr] = useState("");
  const [docxGuideOpen, setDocxGuideOpen] = useState(false);

  const [configExpanded, setConfigExpanded] = useState(false);
  const [questionListExpanded, setQuestionListExpanded] = useState(false);
  const [reimportExpanded, setReimportExpanded] = useState(false);
  const [reimportConfirmOpen, setReimportConfirmOpen] = useState(false);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [isImportingDocx, setIsImportingDocx] = useState(false);

  const replaceDocxRef = useRef<HTMLInputElement>(null);
  const appendDocxRef = useRef<HTMLInputElement>(null);

  // Submission detail & grading modals
  const [viewingSub, setViewingSub] = useState<SubmissionModel | null>(null);
  const [gradingSub, setGradingSub] = useState<{
    sub: SubmissionModel;
    suggestedScore?: number;
  } | null>(null);
  const [gradeScoreStr, setGradeScoreStr] = useState("");
  const [gradeFeedback, setGradeFeedback] = useState("");
  const [isSavingGrade, setIsSavingGrade] = useState(false);

  const syncDraftsFromConfig = (cfg: AssignmentExamConfig, maxScore: number) => {
    setOpenAtStr(toDatetimeLocalValue(cfg.openAt));
    setCloseAtStr(toDatetimeLocalValue(cfg.closeAt));
    setDurationStr(String(cfg.durationMinutes ?? 45));

    const hasExplicitStructure =
      cfg.questionsPerExam != null ||
      cfg.trueFalseCount != null ||
      (cfg.questions.length === 0 && cfg.essayCountPerExam != null);
    const dist = getEffectiveDistribution(cfg);
    setScCountStr(hasExplicitStructure ? String(dist.singleChoice) : "");
    setTfCountStr(hasExplicitStructure ? String(dist.trueFalse) : "");
    setEssayCountStr(
      hasExplicitStructure &&
        cfg.essayQuestions.length > 0 &&
        cfg.essayCountPerExam != null
        ? String(getEffectiveEssayCount(cfg))
        : ""
    );

    const hasExplicitScores =
      cfg.objectiveMaxScore != null ||
      cfg.vivaMaxScore != null ||
      cfg.essayMaxScore != null;
    if (hasExplicitScores) {
      const alloc = getExamScoreAllocation(cfg, maxScore);
      setObjScoreStr(String(alloc.objectiveMaxScore));
      setVivaScoreStr(String(alloc.vivaMaxScore));
      setEssayScoreStr(String(alloc.essayMaxScore));
    } else {
      setObjScoreStr("");
      setVivaScoreStr("");
      setEssayScoreStr("");
    }
  };

  const loadData = useCallback(async () => {
    if (!assignmentId) return;
    setIsLoading(true);
    try {
      const [a, subList] = await Promise.all([
        assignmentsService.getById(assignmentId),
        submissionsService.getByAssignment(assignmentId),
      ]);
      if (a) {
        const cfg = parseAssignmentExamConfig(a);
        setAssignment(a);
        setExamConfig(cfg);
        syncDraftsFromConfig(cfg, a.maxScore);
      }
      setSubmissions(subList);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [assignmentId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const parseDistributionDraft = (questions: ExamQuestion[]) => {
    const rawSc = scCountStr.trim();
    const rawTf = tfCountStr.trim();
    if (questions.length === 0) {
      return { questionsPerExam: null, trueFalseCount: null, error: null };
    }

    const scPool = questions.filter((q) => !isTrueFalseQuestion(q)).length;
    const tfPool = questions.filter((q) => isTrueFalseQuestion(q)).length;

    if (rawSc === "") {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Vui lòng nhập số câu hỏi trắc nghiệm (nhập 0 nếu không dùng).",
      };
    }
    if (rawTf === "") {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Vui lòng nhập số câu hỏi Đúng/Sai (nhập 0 nếu không dùng).",
      };
    }

    if (!/^\d+$/.test(rawSc)) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Số câu hỏi trắc nghiệm phải là số nguyên không âm.",
      };
    }
    const parsedSc = Number.parseInt(rawSc, 10);
    if (parsedSc > scPool) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: `Số câu hỏi trắc nghiệm (${parsedSc}) vượt quá ngân hàng hiện có (${scPool} câu).`,
      };
    }

    if (!/^\d+$/.test(rawTf)) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Số câu Đúng / Sai phải là số nguyên không âm.",
      };
    }
    const parsedTf = Number.parseInt(rawTf, 10);
    if (parsedTf > tfPool) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: `Số câu Đúng / Sai (${parsedTf}) vượt quá ngân hàng hiện có (${tfPool} câu).`,
      };
    }

    const total = parsedSc + parsedTf;
    return { questionsPerExam: total, trueFalseCount: parsedTf, error: null };
  };

  const handleSaveSchedule = async () => {
    if (!assignment || !examConfig || isSavingSchedule) return;
    const durationMins = Number.parseInt(durationStr.trim(), 10);
    if (Number.isNaN(durationMins) || durationMins <= 0) {
      toast.showError("Vui lòng nhập thời gian làm bài lớn hơn 0 phút.");
      return;
    }

    const openAt = fromDatetimeLocalValue(openAtStr);
    const closeAt = fromDatetimeLocalValue(closeAtStr);
    if ((openAt == null) !== (closeAt == null)) {
      toast.showError(
        'Vui lòng chọn đầy đủ cả thời gian mở ("Từ") và thời gian đóng ("Đến") của kíp thi.'
      );
      return;
    }
    if (openAt && closeAt && closeAt.getTime() <= openAt.getTime()) {
      toast.showError(
        'Thời gian đóng kíp thi ("Đến") phải sau thời gian bắt đầu ("Từ").'
      );
      return;
    }

    const dist = parseDistributionDraft(examConfig.questions);
    if (dist.error) {
      toast.showError(dist.error);
      return;
    }

    const bankEssays = examConfig.essayQuestions ?? [];
    let parsedEssayPerExam: number | null = null;
    if (bankEssays.length > 0) {
      const rawEssay = essayCountStr.trim();
      if (rawEssay === "") {
        toast.showError(
          "Vui lòng nhập số câu hỏi Tự luận (nhập 0 nếu không dùng)."
        );
        return;
      }
      if (!/^\d+$/.test(rawEssay)) {
        toast.showError("Số câu Tự luận phải là số nguyên không âm.");
        return;
      }
      const rawEssayNum = Number.parseInt(rawEssay, 10);
      if (rawEssayNum > bankEssays.length) {
        toast.showError(
          `Số câu Tự luận (${rawEssayNum}) vượt quá ngân hàng hiện có (${bankEssays.length} câu).`
        );
        return;
      }
      parsedEssayPerExam = rawEssayNum;
    }

    const objectiveInExamCount = dist.questionsPerExam ?? 0;
    const effectiveEssayInExam = parsedEssayPerExam ?? 0;
    if (objectiveInExamCount + effectiveEssayInExam < 1) {
      toast.showError(
        "Tổng số câu hỏi cho mỗi kíp thi phải lớn hơn hoặc bằng 1."
      );
      return;
    }

    const hasObjectiveInExam = objectiveInExamCount > 0;

    const parsedObjScore = parseValidScore(objScoreStr, hasObjectiveInExam);
    const parsedVivaScore = parseValidScore(vivaScoreStr, hasObjectiveInExam);
    const parsedEssayScore = parseValidScore(
      essayScoreStr,
      effectiveEssayInExam > 0
    );

    if (
      parsedObjScore === null ||
      parsedVivaScore === null ||
      parsedEssayScore === null
    ) {
      toast.showError(
        "Vui lòng nhập đầy đủ điểm phân bổ hợp lệ (số không âm) cho các phần có câu hỏi."
      );
      return;
    }

    const totalAllocated = Number(
      (parsedObjScore + parsedVivaScore + parsedEssayScore).toFixed(2)
    );
    if (totalAllocated <= 0) {
      toast.showError(
        "Tổng điểm 3 phần (Trắc nghiệm + Vấn đáp + Tự luận) phải lớn hơn 0."
      );
      return;
    }

    // Tự chia đều điểm cho từng câu Tự luận trong ngân hàng theo điểm phần Tự luận
    const perEssayPoint =
      effectiveEssayInExam > 0
        ? Number((parsedEssayScore / effectiveEssayInExam).toFixed(2))
        : 0;
    const scaledBankEssays: EssayQuestion[] =
      effectiveEssayInExam > 0 && effectiveEssayInExam === bankEssays.length
        ? applyEqualPointsToEssays(bankEssays, parsedEssayScore)
        : bankEssays.map((eq) => ({ ...eq, maxPoints: perEssayPoint }));

    setIsSavingSchedule(true);
    try {
      const nextConfig: AssignmentExamConfig = {
        ...examConfig,
        openAt,
        closeAt,
        durationMinutes: durationMins,
        shuffleQuestions: true,
        questionsPerExam: dist.questionsPerExam,
        trueFalseCount: dist.trueFalseCount,
        essayCountPerExam: parsedEssayPerExam,
        objectiveMaxScore: Number(parsedObjScore.toFixed(2)),
        vivaMaxScore: Number(parsedVivaScore.toFixed(2)),
        essayMaxScore: Number(parsedEssayScore.toFixed(2)),
        vivaEnabled: true,
        vivaQuestionCount: objectiveInExamCount,
        essayQuestions: scaledBankEssays,
      };
      const updated = await assignmentsService.update(assignment.id, {
        description: encodeExamDescription(nextConfig),
        questionsJson: encodeAssignmentQuestions(nextConfig),
        maxScore: totalAllocated,
      });
      setAssignment(updated);
      setExamConfig(nextConfig);
      if (bankEssays.length > 0) {
        setEssayCountStr(String(parsedEssayPerExam ?? 0));
      }
      setObjScoreStr(String(nextConfig.objectiveMaxScore));
      setVivaScoreStr(String(nextConfig.vivaMaxScore));
      setEssayScoreStr(String(nextConfig.essayMaxScore));
      toast.showSuccess(
        "Thành công"
      );
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleImportDocx = async (
    e: React.ChangeEvent<HTMLInputElement>,
    append: boolean
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !assignment || !examConfig || isImportingDocx) return;

    let parsedQuestions: ExamQuestion[];
    let parsedEssays: EssayQuestion[];
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseExamFromDocx(buf, {
        maxScore: assignment.maxScore,
      });
      parsedQuestions = parsed.questions;
      parsedEssays = parsed.essayQuestions;
    } catch (error) {
      toast.showError(extractErrorMessage(error));
      return;
    }

    if (parsedQuestions.length === 0 && parsedEssays.length === 0) {
      toast.showError(
        `Không tìm thấy câu hỏi hợp lệ trong "${file.name}". Vui lòng kiểm tra định dạng theo file mẫu.`
      );
      return;
    }

    const merged = append
      ? renumberExamQuestions([...examConfig.questions, ...parsedQuestions])
      : renumberExamQuestions(parsedQuestions);

    const mergedEssays = append
      ? renumberEssayQuestions(
        [...examConfig.essayQuestions, ...parsedEssays],
        merged.length + 1
      )
      : renumberEssayQuestions(parsedEssays, merged.length + 1);

    const prevFile = examConfig.sourceFileName?.trim() ?? "";
    const nextFileName =
      append && prevFile
        ? prevFile.includes(file.name)
          ? prevFile
          : `${prevFile}, ${file.name}`
        : file.name;

    const hadExplicitStructure =
      examConfig.questionsPerExam != null ||
      examConfig.trueFalseCount != null ||
      (merged.length === 0 && examConfig.essayCountPerExam != null);

    const hadExplicitScores =
      examConfig.objectiveMaxScore != null ||
      examConfig.vivaMaxScore != null ||
      examConfig.essayMaxScore != null;

    setIsImportingDocx(true);
    try {
      const openAt = fromDatetimeLocalValue(openAtStr);
      const closeAt = fromDatetimeLocalValue(closeAtStr);
      const durationMins = Number.parseInt(durationStr.trim(), 10);
      const nextConfig: AssignmentExamConfig = {
        ...examConfig,
        openAt,
        closeAt,
        durationMinutes:
          !Number.isNaN(durationMins) && durationMins > 0
            ? durationMins
            : examConfig.durationMinutes,
        sourceFileName: nextFileName,
        questions: merged,
        essayQuestions: mergedEssays,
        essayCountPerExam:
          mergedEssays.length > 0 &&
            hadExplicitStructure &&
            examConfig.essayCountPerExam != null
            ? Math.min(mergedEssays.length, examConfig.essayCountPerExam)
            : null,
        shuffleQuestions: true,
        vivaEnabled: true,
      };
      const updated = await assignmentsService.update(assignment.id, {
        description: encodeExamDescription(nextConfig),
        questionsJson: encodeAssignmentQuestions(nextConfig),
      });
      setAssignment(updated);
      setExamConfig(nextConfig);
      if (
        mergedEssays.length > 0 &&
        hadExplicitStructure &&
        nextConfig.essayCountPerExam != null
      ) {
        setEssayCountStr(String(nextConfig.essayCountPerExam));
      } else {
        setEssayCountStr("");
      }
      if (hadExplicitScores) {
        const nextAlloc = getExamScoreAllocation(
          nextConfig,
          assignment.maxScore
        );
        setObjScoreStr(String(nextAlloc.objectiveMaxScore));
        setVivaScoreStr(String(nextAlloc.vivaMaxScore));
        setEssayScoreStr(String(nextAlloc.essayMaxScore));
      } else {
        setObjScoreStr("");
        setVivaScoreStr("");
        setEssayScoreStr("");
      }
      const parts: string[] = [];
      if (parsedQuestions.length > 0) {
        parts.push(`${parsedQuestions.length} câu TN/Đúng-Sai`);
      }
      if (parsedEssays.length > 0) {
        parts.push(`${parsedEssays.length} câu Tự luận`);
      }
      toast.showSuccess(
        append
          ? `Đã thêm ${parts.join(" và ")} từ "${file.name}".`
          : `Đã nhập ${parts.join(" và ")} từ "${file.name}".`
      );
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsImportingDocx(false);
    }
  };

  const openGradeModal = (sub: SubmissionModel, suggestedScore?: number) => {
    setGradingSub({ sub, suggestedScore });
    const initial = sub.score ?? suggestedScore;
    setGradeScoreStr(initial != null ? String(initial) : "");
    setGradeFeedback(sub.feedback ?? "");
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradingSub || !assignment) return;
    const score = Number.parseFloat(gradeScoreStr.trim());
    if (Number.isNaN(score) || score < 0 || score > assignment.maxScore) {
      toast.showError(`Vui lòng nhập điểm từ 0 đến ${assignment.maxScore}.`);
      return;
    }
    setIsSavingGrade(true);
    try {
      await submissionsService.gradeSubmission(gradingSub.sub.id, {
        score,
        feedback: gradeFeedback,
      });
      toast.showSuccess("Đã lưu điểm bài làm.");
      setGradingSub(null);
      await loadData();
    } catch (error) {
      toast.showError(extractErrorMessage(error));
    } finally {
      setIsSavingGrade(false);
    }
  };

  if (isLoading || !assignment || !examConfig) {
    return (
      <LecturerShell>
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#1B3B2E]" />
        </div>
      </LecturerShell>
    );
  }

  const questions = examConfig.questions;
  const tfPool = questions.filter(isTrueFalseQuestion).length;
  const scPool = questions.length - tfPool;
  const essayPool = examConfig.essayQuestions.length;
  const parsedDuration = Number.parseInt(durationStr.trim(), 10);

  const openDraftDate = fromDatetimeLocalValue(openAtStr);
  const closeDraftDate = fromDatetimeLocalValue(closeAtStr);
  const windowStatus = getExamWindowStatusAt(
    { ...examConfig, openAt: openDraftDate, closeAt: closeDraftDate },
    new Date()
  );

  const statusBadge =
    windowStatus === "notScheduled"
      ? { label: "Chưa mở lịch", cls: "bg-[#F3F4F6] text-[#6B7280]" }
      : windowStatus === "upcoming"
        ? { label: "Sắp mở", cls: "bg-[#FEF3C7] text-[#B45309]" }
        : windowStatus === "closed"
          ? { label: "Đã đóng", cls: "bg-[#FEE2E2] text-[#B91C1C]" }
          : { label: "Đang mở", cls: "bg-[#DCFCE7] text-[#15803D]" };

  const validSc = parseValidCount(scCountStr, scPool, questions.length > 0);
  const validTf = parseValidCount(tfCountStr, tfPool, questions.length > 0);
  const validEssay = parseValidCount(essayCountStr, essayPool, essayPool > 0);

  const isCountsInputValid =
    validSc !== null && validTf !== null && validEssay !== null;

  const draftSc = validSc ?? 0;
  const draftTf = validTf ?? 0;
  const draftTotal = draftSc + draftTf;
  const draftEssayCount = validEssay ?? 0;
  const draftGrandTotal = draftTotal + draftEssayCount;
  const isStructureValid = isCountsInputValid && draftGrandTotal >= 1;

  const hasObjInPreview = isStructureValid
    ? draftTotal > 0
    : questions.length > 0;
  const hasEssayInPreview = isStructureValid
    ? draftEssayCount > 0
    : essayPool > 0;

  const validObjScore = parseValidScore(objScoreStr, hasObjInPreview);
  const validVivaScore = parseValidScore(vivaScoreStr, hasObjInPreview);
  const validEssayScore = parseValidScore(essayScoreStr, hasEssayInPreview);

  const isScoresInputValid =
    validObjScore !== null &&
    validVivaScore !== null &&
    validEssayScore !== null;

  const draftObjectiveMax = validObjScore ?? 0;
  const draftVivaMax = validVivaScore ?? 0;
  const draftEssayMax = validEssayScore ?? 0;
  const draftAllocatedTotal = Number(
    (draftObjectiveMax + draftVivaMax + draftEssayMax).toFixed(2)
  );
  const isAllocationValid = isScoresInputValid && draftAllocatedTotal > 0;

  const scorePerQuestion =
    isStructureValid && draftTotal >= 1 && validObjScore !== null
      ? (draftObjectiveMax / draftTotal).toFixed(2)
      : null;
  const scorePerViva =
    isStructureValid && draftTotal >= 1 && validVivaScore !== null
      ? (draftVivaMax / draftTotal).toFixed(2)
      : null;
  const scorePerEssay =
    isStructureValid && draftEssayCount >= 1 && validEssayScore !== null
      ? (draftEssayMax / draftEssayCount).toFixed(2)
      : null;

  const scoredCount = submissions.filter(
    (s) => resolveSubmissionScore(s, examConfig, assignment.maxScore) != null
  ).length;
  const unscoredCount = submissions.length - scoredCount;

  return (
    <LecturerShell onRefresh={() => void loadData()} isRefreshing={isLoading}>
      <div className="space-y-5">
        <div>
          <Link
            href={`/gv/lop/${classId}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#50635D] hover:text-[#1B3B2E]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại lớp học
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-[#111827]">
            {assignment.title}
          </h1>
          <p className="text-sm text-[#6B7280]">
            Tổng điểm:{" "}
            {isAllocationValid ? draftAllocatedTotal : assignment.maxScore}đ •
            Số lượng câu hỏi trong kíp thi: {questions.length} TN/ĐS
            {examConfig.essayQuestions.length > 0
              ? ` và ${examConfig.essayQuestions.length} Tự luận`
              : ""}{" "}
            - {submissions.length} bài nộp
          </p>
        </div>

        {/* Sub-Tabs */}
        <div className="flex gap-1 border-b border-[#E2E8E4]">
          <TabBtn
            active={activeTab === "exam"}
            onClick={() => setActiveTab("exam")}
            icon={<CalendarClock className="h-4 w-4" />}
            label="Kíp thi"
          />
          <TabBtn
            active={activeTab === "submissions"}
            onClick={() => setActiveTab("submissions")}
            icon={<CheckCircle2 className="h-4 w-4" />}
            label={`Bài nộp của học sinh (${submissions.length})`}
          />
          <TabBtn
            active={activeTab === "ai"}
            onClick={() => setActiveTab("ai")}
            icon={<Sparkles className="h-4 w-4" />}
            label="Phân tích AI"
          />
        </div>

        {activeTab === "exam" && (
          <div className="space-y-5">
            {/* Hidden file inputs */}
            <input
              ref={replaceDocxRef}
              type="file"
              accept=".docx"
              onChange={(e) => void handleImportDocx(e, false)}
              className="hidden"
            />
            <input
              ref={appendDocxRef}
              type="file"
              accept=".docx"
              onChange={(e) => void handleImportDocx(e, true)}
              className="hidden"
            />

            {/* Collapsible Section 1: Cấu hình đề thi */}
            <div>
              <button
                type="button"
                onClick={() => setConfigExpanded((v) => !v)}
                className="flex items-center gap-2 text-base font-extrabold text-[#1B3B2E]"
              >
                <Settings2 className="h-5 w-5" />
                <span>Cấu hình đề thi</span>
                {configExpanded ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronRight className="h-5 w-5" />
                )}
              </button>

              {configExpanded && (
                <div className="mt-3 space-y-6 rounded-2xl border border-[#E2E8E4] bg-white p-5">
                  {/* 1. Cấu hình thời gian */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-[#111827]">
                        1. Cấu hình thời gian
                      </h3>
                      <span
                        className={`rounded-full px-3 py-0.5 text-xs font-bold ${statusBadge.cls}`}
                      >
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[#1B3B2E]">
                          Từ
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="datetime-local"
                            value={openAtStr}
                            onChange={(e) => setOpenAtStr(e.target.value)}
                            className="flex-1 rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                          />
                          {openAtStr && (
                            <button
                              type="button"
                              onClick={() => setOpenAtStr("")}
                              className="rounded-xl border border-[#E2E8E4] px-2.5 text-xs font-semibold text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            >
                              Xoá
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold text-[#1B3B2E]">
                          Đến
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="datetime-local"
                            value={closeAtStr}
                            onChange={(e) => setCloseAtStr(e.target.value)}
                            className="flex-1 rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                          />
                          {closeAtStr && (
                            <button
                              type="button"
                              onClick={() => setCloseAtStr("")}
                              className="rounded-xl border border-[#E2E8E4] px-2.5 text-xs font-semibold text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                            >
                              Xoá
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3.5">
                      <label className="mb-1 block text-xs font-bold text-[#111827]">
                        Thời gian làm bài (phút)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          value={durationStr}
                          onChange={(e) => setDurationStr(e.target.value)}
                          className="w-36 rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {PRESET_MINUTES.map((mins) => (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => setDurationStr(String(mins))}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${parsedDuration === mins
                                ? "border-[#1B3B2E] bg-[#DBEDDB] text-[#1B3B2E]"
                                : "border-[#E2E8E4] bg-white text-[#50635D] hover:border-[#1B3B2E]"
                                }`}
                            >
                              {mins} phút
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <hr className="border-[#E2E8E4]" />

                  {/* 2. Tải câu hỏi */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-[#111827]">
                        2. Tải câu hỏi
                      </h3>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                      {questions.length === 0 &&
                        examConfig.essayQuestions.length === 0 ? (
                        <button
                          type="button"
                          disabled={isImportingDocx}
                          onClick={() => replaceDocxRef.current?.click()}
                          className="flex items-center gap-3 rounded-2xl border border-[#B7D8BA] bg-[#EDF6ED] p-3.5 text-left transition hover:bg-[#E1F1E1] disabled:opacity-60"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B3B2E] text-white">
                            {isImportingDocx ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : (
                              <Upload className="h-5 w-5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#1B3B2E]">
                              Nhập đề thi từ file Word (.docx)
                            </p>
                            <p className="truncate text-xs text-[#50635D]">
                              {isImportingDocx
                                ? "Đang đọc câu hỏi TN, Đúng/Sai & Tự luận (_TL_)..."
                                : "Đề thi được nhập theo cú pháp file mẫu"}
                            </p>
                          </div>
                        </button>
                      ) : (
                        <div className="flex items-stretch overflow-hidden rounded-2xl border border-[#B7D8BA] bg-[#EDF6ED]">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <button
                              type="button"
                              disabled={isImportingDocx}
                              onClick={() => appendDocxRef.current?.click()}
                              className="flex min-w-0 items-center gap-3 p-3.5 text-left transition hover:bg-[#E1F1E1] disabled:opacity-60"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B3B2E] text-white">
                                {isImportingDocx ? (
                                  <Loader2 className="h-5 w-5 animate-spin" />
                                ) : (
                                  <PlusSquare className="h-5 w-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#1B3B2E]">
                                  Thêm câu hỏi từ file Word
                                </p>
                                <p className="truncate text-xs text-[#50635D]">
                                  {isImportingDocx
                                    ? "Đang đọc câu hỏi..."
                                    : examConfig.sourceFileName
                                      ? `Đã tải: ${examConfig.sourceFileName}`
                                      : "Chọn file Word (.docx) để bổ sung TN, Đ/S hoặc _TL_"}
                                </p>
                              </div>
                            </button>

                            {reimportExpanded && (
                              <button
                                type="button"
                                disabled={isImportingDocx}
                                onClick={() => setReimportConfirmOpen(true)}
                                className="flex min-w-0 items-center gap-3 border-t border-[#B7D8BA] p-3.5 text-left transition hover:bg-[#E1F1E1] disabled:opacity-60"
                              >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B91C1C]/12 text-[#B91C1C]">
                                  <RotateCcw className="h-5 w-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-[#B91C1C]">
                                    Nhập lại toàn bộ đề từ file Word
                                  </p>
                                  <p className="truncate text-xs text-[#50635D]">
                                    Xoá bộ câu hỏi hiện tại và tải file mới
                                  </p>
                                </div>
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={isImportingDocx}
                            onClick={() => setReimportExpanded((v) => !v)}
                            title={
                              reimportExpanded
                                ? "Thu gọn tuỳ chọn"
                                : "Mở rộng tuỳ chọn nhập lại đề"
                            }
                            aria-label="Mở rộng tuỳ chọn nhập lại đề"
                            className="flex shrink-0 items-center justify-center border-l border-[#B7D8BA] px-4 text-[#1B3B2E] transition hover:bg-[#DCEFD9] disabled:opacity-60"
                          >
                            {reimportExpanded ? (
                              <ChevronUp className="h-5 w-5" />
                            ) : (
                              <ChevronDown className="h-5 w-5" />
                            )}
                          </button>
                        </div>
                      )}

                      <a
                        href="/templates/cauhoi_mau.docx"
                        download="cauhoi_mau.docx"
                        className="flex flex-col items-center justify-center gap-1 self-start rounded-2xl border border-[#E2E8E4] bg-[#F7F9F7] px-4 py-3.5 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                      >
                        <Download className="h-5 w-5" />
                        Tải file mẫu
                      </a>

                      <button
                        type="button"
                        onClick={() => setDocxGuideOpen(true)}
                        className="flex flex-col items-center justify-center gap-1 self-start rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3.5 text-xs font-bold text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
                      >
                        <HelpCircle className="h-5 w-5" />
                        Xem cú pháp
                      </button>
                    </div>

                    {/* Box hiển thị số lượng câu hỏi theo từng loại */}
                    <div className="mt-3 grid grid-cols-1 divide-y divide-[#E2E8E4] rounded-2xl border border-[#E2E8E4] bg-[#FAFBF9] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="px-4 py-2.5 text-center">
                        <span className="text-xs font-medium text-[#6B7280]">
                          Trắc nghiệm:{" "}
                        </span>
                        <span className="text-sm font-extrabold text-[#1B3B2E]">
                          {scPool} câu
                        </span>
                      </div>
                      <div className="px-4 py-2.5 text-center">
                        <span className="text-xs font-medium text-[#6B7280]">
                          Đúng sai:{" "}
                        </span>
                        <span className="text-sm font-extrabold text-[#1B3B2E]">
                          {tfPool} câu
                        </span>
                      </div>
                      <div className="px-4 py-2.5 text-center">
                        <span className="text-xs font-medium text-[#6B7280]">
                          Tự luận:{" "}
                        </span>
                        <span className="text-sm font-extrabold text-[#1B3B2E]">
                          {essayPool} câu
                        </span>
                      </div>
                    </div>
                  </div>

                  <hr className="border-[#E2E8E4]" />

                  {/* 3. Số lượng câu hỏi */}
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-[#111827]">
                        3. Số lượng câu hỏi
                      </h3>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                        <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                          Số câu hỏi trắc nghiệm{" "}
                          {questions.length > 0 && (
                            <span className="text-[#DC2626]">*</span>
                          )}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={scPool}
                          required={questions.length > 0}
                          value={scCountStr}
                          onChange={(e) => setScCountStr(e.target.value)}
                          className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E]"
                        />
                        {questions.length > 0 && (
                          <p className="mt-1.5 text-[11.5px] text-[#50635D]">
                            Hiện có: {scPool} câu
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                        <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                          Số câu Đúng/Sai{" "}
                          {questions.length > 0 && (
                            <span className="text-[#DC2626]">*</span>
                          )}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={tfPool}
                          required={questions.length > 0}
                          value={tfCountStr}
                          onChange={(e) => setTfCountStr(e.target.value)}
                          className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E]"
                        />
                        {questions.length > 0 && (
                          <p className="mt-1.5 text-[11.5px] text-[#50635D]">
                            Hiện có: {tfPool} câu
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                        <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                          Số câu Tự luận{" "}
                          {essayPool > 0 && (
                            <span className="text-[#DC2626]">*</span>
                          )}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={essayPool}
                          required={essayPool > 0}
                          disabled={essayPool === 0}
                          value={essayCountStr}
                          onChange={(e) => setEssayCountStr(e.target.value)}
                          className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E] disabled:opacity-50"
                        />
                        <p className="mt-1.5 text-[11.5px] text-[#50635D]">
                          Hiện có: {essayPool} câu
                        </p>
                      </div>
                    </div>

                    {(questions.length > 0 || essayPool > 0) &&
                      isStructureValid && (
                        <div className="rounded-xl border border-[#B7D8BA] bg-[#EDF6ED] p-3.5 text-xs">
                          <p className="font-bold text-[#1B3B2E]">
                            Số lượng câu hỏi trong 1 đề: {draftGrandTotal} câu (
                            {draftSc} Trắc nghiệm • {draftTf} Đúng/Sai
                            {draftEssayCount > 0
                              ? ` • ${draftEssayCount} Tự luận`
                              : ""}
                            )
                          </p>
                          <p className="mt-1 text-[#50635D]">
                            {scorePerQuestion
                              ? `TN/ĐS: ${draftObjectiveMax}đ (${scorePerQuestion}đ/câu)`
                              : `TN/ĐS: ${draftObjectiveMax}đ`}
                            {scorePerViva
                              ? ` • Vấn đáp AI: ${draftVivaMax}đ (${scorePerViva}đ/câu)`
                              : ` • Vấn đáp AI: ${draftVivaMax}đ`}
                            {draftEssayCount > 0
                              ? scorePerEssay
                                ? ` • Tự luận: ${draftEssayMax}đ (${scorePerEssay}đ/câu)`
                                : ` • Tự luận: ${draftEssayMax}đ`
                              : ""}
                            .
                          </p>
                        </div>
                      )}

                    <hr className="border-[#E2E8E4]" />

                    {/* 4. Phân bổ điểm 3 phần (Tổng = Trắc nghiệm + Vấn đáp + Tự luận) */}
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15px] font-bold text-[#111827]">
                          4. Phân bổ điểm 3 phần
                        </h3>
                      </div>

                      {/* 3-Part Score Distribution Inputs */}
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                          <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                            Điểm Trắc nghiệm &amp; Đúng/Sai{" "}
                            {hasObjInPreview && (
                              <span className="text-[#DC2626]">*</span>
                            )}
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              required={hasObjInPreview}
                              disabled={!hasObjInPreview}
                              value={!hasObjInPreview ? "" : objScoreStr}
                              onChange={(e) => setObjScoreStr(e.target.value)}
                              className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E] disabled:opacity-50"
                            />
                            <span className="text-xs font-bold text-[#6B7280]">
                              đ
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                          <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                            Điểm Vấn đáp AI{" "}
                            {hasObjInPreview && (
                              <span className="text-[#DC2626]">*</span>
                            )}
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              required={hasObjInPreview}
                              disabled={!hasObjInPreview}
                              value={!hasObjInPreview ? "" : vivaScoreStr}
                              onChange={(e) => setVivaScoreStr(e.target.value)}
                              className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E] disabled:opacity-50"
                            />
                            <span className="text-xs font-bold text-[#6B7280]">
                              đ
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
                          <label className="mb-1.5 block text-xs font-bold text-[#111827]">
                            Điểm Tự luận{" "}
                            {hasEssayInPreview && (
                              <span className="text-[#DC2626]">*</span>
                            )}
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              required={hasEssayInPreview}
                              disabled={!hasEssayInPreview}
                              value={!hasEssayInPreview ? "" : essayScoreStr}
                              onChange={(e) => setEssayScoreStr(e.target.value)}
                              className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3 py-2 text-sm font-bold text-[#111827] outline-none focus:border-[#1B3B2E] disabled:opacity-50"
                            />
                            <span className="text-xs font-bold text-[#6B7280]">
                              đ
                            </span>
                          </div>
                        </div>
                      </div>

                      {isAllocationValid && (
                        <div className="rounded-xl border border-[#B7D8BA] bg-[#EDF6ED] p-3.5 text-xs text-[#1B3B2E]">
                          <p className="font-bold">
                            Tổng điểm bài thi: {draftAllocatedTotal}đ.
                          </p>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isSavingSchedule}
                      onClick={() => void handleSaveSchedule()}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1B3B2E] text-sm font-bold text-white transition hover:bg-[#142D23] disabled:opacity-60"
                    >
                      {isSavingSchedule ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Lưu cấu hình đề thi
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Section 2: Danh sách câu hỏi */}
            <div>
              <button
                type="button"
                onClick={() => setQuestionListExpanded((v) => !v)}
                className="flex w-full items-center justify-between text-base font-extrabold text-[#1B3B2E]"
              >
                <span className="flex items-center gap-2">
                  <ListOrdered className="h-5 w-5" />
                  <span>Danh sách câu hỏi</span>
                  {questionListExpanded ? (
                    <ChevronDown className="h-5 w-5" />
                  ) : (
                    <ChevronRight className="h-5 w-5" />
                  )}
                </span>
                <span className="rounded-full bg-[#EDF6ED] px-3 py-0.5 text-xs font-bold text-[#1B3B2E]">
                  {questions.length + examConfig.essayQuestions.length} câu
                  {examConfig.essayQuestions.length > 0
                    ? ` (${questions.length} TN/ĐS + ${examConfig.essayQuestions.length} Tự luận)`
                    : ""}
                </span>
              </button>

              {questionListExpanded && (
                <div className="mt-3 space-y-3">
                  {questions.length === 0 &&
                    examConfig.essayQuestions.length === 0 ? (
                    <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
                      Chưa có câu hỏi nào được tải lên.
                    </div>
                  ) : (
                    <>
                      {questions.map((q, idx) => (
                        <div
                          key={`${q.number}-${idx}`}
                          className="rounded-2xl border border-[#E2E8E4] bg-white p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 text-sm leading-relaxed text-[#111827]">
                              <LatexText
                                text={q.question}
                                prefix={
                                  <span className="font-bold text-[#1B3B2E]">
                                    Câu {idx + 1}.{" "}
                                  </span>
                                }
                              />
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${isTrueFalseQuestion(q)
                                ? "bg-[#EDF6ED] text-[#1B3B2E]"
                                : "bg-[#F3F4F6] text-[#6B7280]"
                                }`}
                            >
                              {isTrueFalseQuestion(q)
                                ? "Đúng / Sai"
                                : "Trắc nghiệm"}
                            </span>
                          </div>
                          <div className="mt-3 space-y-1.5">
                            {q.options.map((opt) => (
                              <div
                                key={opt.label}
                                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${opt.isCorrect
                                  ? "border-[#86EFAC] bg-[#EDF6ED]"
                                  : isTrueFalseQuestion(q)
                                    ? "border-[#FCA5A5] bg-[#FEF2F2]"
                                    : "border-[#E5E7EB] bg-[#F9FAFB]"
                                  }`}
                              >
                                <span
                                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${opt.isCorrect
                                    ? "bg-[#16A34A] text-white"
                                    : isTrueFalseQuestion(q)
                                      ? "bg-[#DC2626] text-white"
                                      : "border border-[#E2E8E4] bg-white text-[#111827]"
                                    }`}
                                >
                                  {opt.label}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <LatexText text={opt.text} />
                                </div>
                                {isTrueFalseQuestion(q) ? (
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${opt.isCorrect
                                      ? "bg-[#DCFCE7] text-[#15803D]"
                                      : "bg-[#FEE2E2] text-[#B91C1C]"
                                      }`}
                                  >
                                    {opt.isCorrect ? "Đúng" : "Sai"}
                                  </span>
                                ) : opt.isCorrect ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}

                      {examConfig.essayQuestions.map((eq, idx) => (
                        <div
                          key={`essay-${eq.number}-${idx}`}
                          className="rounded-2xl border border-[#BFDBFE] bg-[#F8FBFF] p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 text-sm leading-relaxed text-[#111827]">
                              <LatexText
                                text={eq.question}
                                prefix={
                                  <span className="font-bold text-[#1B3B2E]">
                                    Câu {questions.length + idx + 1} (_TL_).{" "}
                                  </span>
                                }
                              />
                            </div>
                            <span className="shrink-0 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                              Tự luận · {eq.maxPoints}đ
                            </span>
                          </div>
                          <p className="mt-1.5 text-[11px] font-semibold text-[#50635D]">
                            Chủ đề: {eq.topic}
                            {eq.rubricHint ? ` • Barem: ${eq.rubricHint}` : ""}
                          </p>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "submissions" && (
          <div className="space-y-4">
            {/* Summary Bar */}
            <div className="grid grid-cols-3 divide-x divide-[#E2E8E4] rounded-2xl border border-[#E2E8E4] bg-white py-4 text-center">
              <div>
                <p className="text-xl font-extrabold text-[#1B3B2E]">
                  {submissions.length}
                </p>
                <p className="text-xs text-[#6B7280]">Tổng bài nộp</p>
              </div>
              <div>
                <p className="text-xl font-extrabold text-[#15803D]">
                  {scoredCount}
                </p>
                <p className="text-xs text-[#6B7280]">Đã có điểm</p>
              </div>
              <div>
                <p className="text-xl font-extrabold text-[#B45309]">
                  {unscoredCount}
                </p>
                <p className="text-xs text-[#6B7280]">Chờ chấm</p>
              </div>
            </div>

            {submissions.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8E4] bg-white p-10 text-center text-sm text-[#6B7280]">
                Chưa có học sinh nào nộp bài trong kíp thi này.
              </div>
            ) : (
              <div className="space-y-3">
                {submissions.map((sub) => {
                  const stuName = sub.student?.fullName ?? "Học sinh";
                  const stuCode = getStudentCodeText(sub.student);
                  const quizData = resolveQuizDataFromSubmission(sub);
                  const examQs = resolveQuestionsForSubmission(
                    examConfig,
                    quizData
                  );
                  const subEssays = resolveEssaysForSubmission(
                    examConfig,
                    quizData
                  );
                  const subAlloc = getExamScoreAllocation(
                    examConfig,
                    assignment.maxScore,
                    subEssays
                  );
                  const objectiveMax = subAlloc.objectiveMaxScore;
                  const essayMax = subAlloc.essayMaxScore;
                  const evalResult = quizData
                    ? evaluateQuizSubmission(quizData, examQs, objectiveMax)
                    : null;
                  const effectiveScore = resolveSubmissionScore(
                    sub,
                    examConfig,
                    assignment.maxScore
                  );
                  const interviewDone = quizData?.interviewCompleted === true;
                  const interviewCount = quizData?.interviewRecords.length ?? 0;
                  const uploadedEssays = (quizData?.essayAnswers ?? []).filter(
                    (e) => e.uploadStatus === "uploaded"
                  ).length;
                  const focusViolations = quizData?.focusViolations ?? 0;

                  let preview = "Không có nội dung hiển thị.";
                  if (quizData && evalResult && evalResult.totalQuestions > 0) {
                    const tag =
                      quizData.submitReason === SUBMIT_REASON_LEFT_SCREEN
                        ? " (Tự nộp do thoát màn hình)"
                        : quizData.autoSubmitted
                          ? " (Tự thu khi hết giờ)"
                          : "";
                    preview = `Bài thi: chọn ${evalResult.answeredCount}/${evalResult.totalQuestions} câu • Đúng ${evalResult.correctCount}/${evalResult.totalQuestions} câu${tag}`;
                  } else if (sub.content && sub.content.trim()) {
                    preview = `Bài làm: ${sub.content.trim()}`;
                  }

                  return (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-[#E2E8E4] bg-white p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar
                            name={stuName}
                            avatarUrl={sub.student?.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#111827]">
                              {stuName}
                            </p>
                            <p className="truncate text-xs text-[#6B7280]">
                              MSSV: {stuCode} • Nộp lúc{" "}
                              {formatDateTimeVi(sub.submittedAt)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${effectiveScore != null
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : "bg-[#FEF3C7] text-[#B45309]"
                            }`}
                        >
                          {effectiveScore != null
                            ? `${effectiveScore}/${assignment.maxScore}`
                            : "Chưa chấm"}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-[#111827]">{preview}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                        {evalResult && evalResult.totalQuestions > 0 && (
                          <span className="rounded-lg border border-[#C8DEC1] bg-[#EDF6ED] px-2.5 py-0.5 text-[#15803D]">
                            Tự động: {evalResult.autoScore}/{objectiveMax}đ
                          </span>
                        )}
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 ${interviewDone
                            ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                            : "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                            }`}
                        >
                          Vấn đáp AI:{" "}
                          {interviewDone
                            ? quizData?.vivaUnderstandingPct != null
                              ? `Hiểu bản chất ${quizData.vivaUnderstandingPct}%`
                              : `Hoàn thành (${interviewCount} câu)`
                            : "Chưa hoàn thành"}
                        </span>
                        {examConfig.essayQuestions.length > 0 && (
                          <span className="rounded-lg border border-[#E2E8E4] bg-[#FAFBF9] px-2.5 py-0.5 text-[#374151]">
                            Tự luận ({essayMax}đ): {uploadedEssays}/
                            {examConfig.essayQuestions.length} ảnh
                          </span>
                        )}
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 ${focusViolations === 0
                            ? "border-[#C8DEC1] bg-[#EDF6ED] text-[#15803D]"
                            : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                            }`}
                        >
                          Tập trung: {focusViolations}/
                          {examConfig.maxFocusViolations}
                        </span>
                      </div>

                      {sub.feedback && sub.feedback.trim() && (
                        <p className="mt-2 text-xs text-[#6B7280]">
                          Nhận xét: {sub.feedback.trim()}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap justify-end gap-2">
                        <Link
                          href={`/gv/lop/${classId}/bai-tap/${assignment.id}/cham-bai/${sub.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-[#142D23]"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#D4F077]" />
                          Chấm bài & Chốt điểm
                        </Link>
                        <Link
                          href={`/gv/lop/${classId}/bai-tap/${assignment.id}/van-dap/${sub.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E4] px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
                        >
                          <Brain className="h-3.5 w-3.5" />
                          Xem vấn đáp
                        </Link>
                        <button
                          type="button"
                          onClick={() => setViewingSub(sub)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E4] px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Xem nhanh TN/ĐS
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openGradeModal(sub, evalResult?.autoScore)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EDF6ED] px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#DBEDDB]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Sửa nhanh điểm
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "ai" && (
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EDF6ED] text-[#1B3B2E]">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">
                  Phân tích bài làm của học sinh bằng AI
                </h2>
                <span className="mt-1.5 inline-block rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-[11.5px] font-bold text-[#B45309]">
                  Đang phát triển
                </span>
              </div>
            </div>
            <p className="mt-3.5 text-sm leading-relaxed text-[#6B7280]">
              Đang phát triển — Tính năng phân tích chi tiết bài làm của học
              sinh, thống kê lỗi sai phổ biến và đánh giá mức độ hiểu bài bằng
              AI sẽ sớm được cập nhật tại đây.
            </p>
            <div className="mt-4 rounded-xl border border-[#E2E8E4] bg-[#F9FAFB] p-3.5 text-xs">
              <p className="font-bold text-[#111827]">
                Bài tập: {assignment.title}
              </p>
              <p className="mt-1 text-[#6B7280]">
                Dữ liệu hiện có: {submissions.length} bài nộp •{" "}
                {questions.length} câu hỏi
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Re-import Word Dialog */}
      <Modal
        open={reimportConfirmOpen}
        onClose={() => setReimportConfirmOpen(false)}
        title="Cảnh báo nhập lại đề trắc nghiệm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReimportConfirmOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="button"
              onClick={() => {
                setReimportConfirmOpen(false);
                setReimportExpanded(false);
                replaceDocxRef.current?.click();
              }}
              className="rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-bold text-white hover:bg-[#B91C1C]"
            >
              Xác nhận nhập lại
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#DC2626]" />
          <p className="text-sm leading-relaxed text-[#374151]">
            Thao tác <strong>Nhập lại đề trắc nghiệm từ file Word</strong> sẽ{" "}
            <strong className="text-[#B91C1C]">
              xoá toàn bộ {questions.length} câu hỏi hiện có
            </strong>{" "}
            trong ngân hàng của kíp thi này và thay thế bằng danh sách câu hỏi
            từ file Word mới. Bạn có chắc chắn muốn tiếp tục không?
          </p>
        </div>
      </Modal>

      {/* Submission Detail Modal */}
      <Modal
        open={Boolean(viewingSub)}
        onClose={() => setViewingSub(null)}
        title={`Bài làm: ${viewingSub?.student?.fullName ?? "Học sinh"}`}
        subtitle={
          viewingSub
            ? `MSSV: ${getStudentCodeText(viewingSub.student)} • Nộp lúc ${formatDateTimeVi(viewingSub.submittedAt)}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          viewingSub && (
            <>
              <button
                type="button"
                onClick={() => setViewingSub(null)}
                className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = viewingSub;
                  const qd = resolveQuizDataFromSubmission(s);
                  const qs = resolveQuestionsForSubmission(examConfig, qd);
                  const ev = qd
                    ? evaluateQuizSubmission(qd, qs, assignment.maxScore)
                    : undefined;
                  setViewingSub(null);
                  openGradeModal(s, ev?.autoScore);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B3B2E] px-4 py-2 text-sm font-bold text-white"
              >
                <FileText className="h-4 w-4" />
                Nhận xét / Điểm
              </button>
            </>
          )
        }
      >
        {viewingSub &&
          (() => {
            const qd = resolveQuizDataFromSubmission(viewingSub);
            const qs = resolveQuestionsForSubmission(examConfig, qd);
            const ev = qd
              ? evaluateQuizSubmission(qd, qs, assignment.maxScore)
              : null;
            const score = resolveSubmissionScore(
              viewingSub,
              examConfig,
              assignment.maxScore
            );
            return (
              <div className="space-y-3">
                {score != null && (
                  <div className="rounded-xl border border-[#B7D8BA] bg-[#EDF6ED] p-3 text-sm font-bold text-[#1B3B2E]">
                    {ev && ev.totalQuestions > 0
                      ? `Điểm chấm tự động: ${score}/${assignment.maxScore} (Đúng ${ev.correctCount}/${ev.totalQuestions} câu)`
                      : `Điểm hiện tại: ${score}/${assignment.maxScore}`}
                  </div>
                )}
                {qd && qs.length > 0 ? (
                  qs.map((q, idx) => (
                    <ExamQuestionReviewCard
                      key={`${q.number}-${idx}`}
                      question={q}
                      displayNumber={idx + 1}
                      selectedLabel={qd.answers[String(q.number)]}
                      trueFalseSelections={qd.trueFalseAnswers[String(q.number)]}
                      viewerRole="lecturer"
                    />
                  ))
                ) : (
                  <div className="rounded-xl border border-[#E2E8E4] bg-[#F9FAFB] p-4 text-sm text-[#111827]">
                    {viewingSub.content && <p>{viewingSub.content}</p>}
                  </div>
                )}
              </div>
            );
          })()}
      </Modal>

      {/* Grade Submission Modal */}
      <Modal
        open={Boolean(gradingSub)}
        onClose={() => setGradingSub(null)}
        title={`Chấm điểm: ${gradingSub?.sub.student?.fullName ?? "Học sinh"}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setGradingSub(null)}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              form="grade-sub-form"
              disabled={isSavingGrade}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {isSavingGrade && <Loader2 className="h-4 w-4 animate-spin" />}
              Lưu điểm
            </button>
          </>
        }
      >
        <form
          id="grade-sub-form"
          onSubmit={(e) => void handleSaveGrade(e)}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111827]">
              Điểm (tối đa {assignment.maxScore}) *
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              max={assignment.maxScore}
              value={gradeScoreStr}
              onChange={(e) => setGradeScoreStr(e.target.value)}
              required
              className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111827]">
              Nhận xét của giảng viên
            </label>
            <textarea
              rows={3}
              value={gradeFeedback}
              onChange={(e) => setGradeFeedback(e.target.value)}
              placeholder="Nhập nhận xét cho học sinh..."
              className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
            />
          </div>
        </form>
      </Modal>

      {/* Word Template Format Guide Modal */}
      <Modal
        open={docxGuideOpen}
        onClose={() => setDocxGuideOpen(false)}
        title="Hướng dẫn soạn đề thi bằng Word"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <a
              href="/templates/cauhoi_mau.docx"
              download="cauhoi_mau.docx"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B3B2E] px-4 py-2 text-xs font-bold text-[#1B3B2E] hover:bg-[#EDF6ED]"
            >
              <Download className="h-4 w-4" />
              Tải cauhoi_mau.docx
            </a>
            <button
              type="button"
              onClick={() => setDocxGuideOpen(false)}
              className="rounded-xl bg-[#1B3B2E] px-5 py-2 text-xs font-bold text-white hover:bg-[#142D23]"
            >
              Đã hiểu
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs leading-relaxed text-[#374151]">
          <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
            <p className="font-extrabold text-[#1B3B2E]">
              1. Trắc nghiệm khách quan
            </p>
            <pre className="mt-1.5 overflow-x-auto rounded-lg border border-[#E5EAE7] bg-white p-2.5 font-mono text-[11.5px] text-[#111827]">
              {`Câu 1. Tính giới hạn $L = \\lim_{x \\to 0} \\frac{\\sin 3x}{x}$.
A. $1$
B.* $3$
C. $0$
D. $\\frac{1}{3}$`}
            </pre>
          </div>

          <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
            <p className="font-extrabold text-[#1B3B2E]">
              2. Câu hỏi Đúng/Sai
            </p>
            <pre className="mt-1.5 overflow-x-auto rounded-lg border border-[#E5EAE7] bg-white p-2.5 font-mono text-[11.5px] text-[#111827]">
              {`Câu 18. Cho hàm số $f(x) = x^3 - 3x + 2$. Các khẳng định nào sau đây đúng?
A.* Hàm số đạt cực đại tại $x = -1$
B. Hàm số đồng biến trên $(-1; 1)$
C.* Giá trị lớn nhất trên $[-2; 2]$ bằng $4$
D.* Giá trị nhỏ nhất trên $[-2; 2]$ bằng $0$`}
            </pre>
          </div>

          <div className="rounded-xl border border-[#E2E8E4] bg-[#FAFBF9] p-3.5">
            <p className="font-extrabold text-[#1B3B2E]">3. Tự luận</p>
            <pre className="mt-1.5 overflow-x-auto rounded-lg border border-[#BFDBFE] bg-white p-2.5 font-mono text-[11.5px] text-[#111827]">
              {`Câu 2. _TL_ Tính tích phân $I = \\int_0^3 \\frac{x}{\\sqrt{x + 1}}\\,dx$ bằng đổi biến.
Câu 3. _TL_ Xét sự hội tụ của tích phân suy rộng $J = \\int_1^{+\\infty} \\frac{1}{x^2}\\,dx$.`}
            </pre>
          </div>
        </div>
      </Modal>
    </LecturerShell>
  );
}

function TabBtn({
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
      className={`inline-flex items-center gap-2 border-b-[2.5px] px-4 py-2.5 text-sm font-bold transition ${active
        ? "border-[#1B3B2E] text-[#1B3B2E]"
        : "border-transparent text-[#6B7280] hover:text-[#111827]"
        }`}
    >
      {icon}
      {label}
    </button>
  );
}