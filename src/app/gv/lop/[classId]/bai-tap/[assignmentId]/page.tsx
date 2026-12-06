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
  type ExamQuestion,
  SUBMIT_REASON_LEFT_SCREEN,
  encodeExamDescription,
  evaluateQuizSubmission,
  examQuestionToMap,
  getEffectiveDistribution,
  getExamWindowStatusAt,
  isTrueFalseQuestion,
  parseAssignmentExamConfig,
  resolveQuestionsForSubmission,
  resolveQuizDataFromSubmission,
  resolveSubmissionScore,
} from "@/lib/models/exam";
import { assignmentsService } from "@/lib/services/assignments";
import { submissionsService } from "@/lib/services/submissions";
import {
  parseQuestionsFromDocx,
  renumberExamQuestions,
} from "@/lib/parsers/docx-parser";
import {
  extractErrorMessage,
  formatDateTimeVi,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from "@/lib/utils/format";

const PRESET_MINUTES = [15, 30, 45, 60, 90];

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
  const [shuffleDraft, setShuffleDraft] = useState(false);
  const [scCountStr, setScCountStr] = useState("");
  const [tfCountStr, setTfCountStr] = useState("");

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

  const syncDraftsFromConfig = (cfg: AssignmentExamConfig) => {
    setOpenAtStr(toDatetimeLocalValue(cfg.openAt));
    setCloseAtStr(toDatetimeLocalValue(cfg.closeAt));
    setDurationStr(String(cfg.durationMinutes ?? 45));
    setShuffleDraft(cfg.shuffleQuestions);
    const hasExplicit =
      cfg.questionsPerExam != null || cfg.trueFalseCount != null;
    const dist = getEffectiveDistribution(cfg);
    setScCountStr(hasExplicit ? String(dist.singleChoice) : "");
    setTfCountStr(hasExplicit ? String(dist.trueFalse) : "");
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
        syncDraftsFromConfig(cfg);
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

    const parsedSc = Number.parseInt(rawSc, 10);
    if (Number.isNaN(parsedSc) || parsedSc < 0) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Số câu hỏi trắc nghiệm phải là số nguyên không âm.",
      };
    }
    if (parsedSc > scPool) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: `Số câu hỏi trắc nghiệm (${parsedSc}) vượt quá ngân hàng hiện có (${scPool} câu).`,
      };
    }

    const parsedTf = Number.parseInt(rawTf, 10);
    if (Number.isNaN(parsedTf) || parsedTf < 0) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Số câu Đúng / Sai phải là số nguyên không âm.",
      };
    }
    if (parsedTf > tfPool) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: `Số câu Đúng / Sai (${parsedTf}) vượt quá ngân hàng hiện có (${tfPool} câu).`,
      };
    }

    const total = parsedSc + parsedTf;
    if (total < 1) {
      return {
        questionsPerExam: null,
        trueFalseCount: null,
        error: "Tổng số câu hỏi cho mỗi kíp thi phải lớn hơn hoặc bằng 1.",
      };
    }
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

    setIsSavingSchedule(true);
    try {
      const nextConfig: AssignmentExamConfig = {
        ...examConfig,
        openAt,
        closeAt,
        durationMinutes: durationMins,
        shuffleQuestions: shuffleDraft,
        questionsPerExam: dist.questionsPerExam,
        trueFalseCount: dist.trueFalseCount,
      };
      const updated = await assignmentsService.update(assignment.id, {
        description: encodeExamDescription(nextConfig),
        questionsJson: examConfig.questions.map(examQuestionToMap),
        dueDate: closeAt,
        clearDueDate: closeAt == null,
      });
      setAssignment(updated);
      setExamConfig(nextConfig);
      toast.showSuccess("Đã lưu thời gian mở kíp thi & cấu hình đề thi.");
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

    let parsed: ExamQuestion[];
    try {
      const buf = await file.arrayBuffer();
      parsed = await parseQuestionsFromDocx(buf);
    } catch (error) {
      toast.showError(extractErrorMessage(error));
      return;
    }

    if (parsed.length === 0) {
      toast.showError(
        `Không tìm thấy câu hỏi hợp lệ trong "${file.name}". Vui lòng kiểm tra định dạng theo cauhoi_mau.docx.`
      );
      return;
    }

    const merged = append
      ? renumberExamQuestions([...examConfig.questions, ...parsed])
      : renumberExamQuestions(parsed);

    const prevFile = examConfig.sourceFileName?.trim() ?? "";
    const nextFileName =
      append && prevFile
        ? prevFile.includes(file.name)
          ? prevFile
          : `${prevFile}, ${file.name}`
        : file.name;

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
        shuffleQuestions: shuffleDraft,
      };
      const updated = await assignmentsService.update(assignment.id, {
        description: encodeExamDescription(nextConfig),
        questionsJson: merged.map(examQuestionToMap),
        dueDate: closeAt,
        clearDueDate: closeAt == null,
      });
      setAssignment(updated);
      setExamConfig(nextConfig);
      toast.showSuccess(
        append
          ? `Đã thêm ${parsed.length} câu hỏi từ "${file.name}" (Tổng: ${merged.length} câu).`
          : `Đã nhập ${parsed.length} câu hỏi từ "${file.name}".`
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

  const hasFilledCounts =
    scCountStr.trim() !== "" && tfCountStr.trim() !== "";
  const draftSc =
    scCountStr.trim() === ""
      ? 0
      : Math.min(scPool, Math.max(0, Number.parseInt(scCountStr, 10) || 0));
  const draftTf =
    tfCountStr.trim() === ""
      ? 0
      : Math.min(tfPool, Math.max(0, Number.parseInt(tfCountStr, 10) || 0));
  const draftTotal = draftSc + draftTf;
  const scorePerQuestion =
    hasFilledCounts && draftTotal >= 1
      ? (assignment.maxScore / draftTotal).toFixed(2)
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
            Điểm tối đa: {assignment.maxScore} • Ngân hàng: {questions.length}{" "}
            câu hỏi • {submissions.length} bài nộp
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
                          Từ (Mở kíp thi)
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
                          Đến (Đóng kíp thi)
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
                              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                parsedDuration === mins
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
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-[#111827]">
                        2. Tải câu hỏi (.docx)
                      </h3>
                      {questions.length > 0 && (
                        <span className="rounded-full bg-[#EDF6ED] px-3 py-0.5 text-xs font-bold text-[#1B3B2E]">
                          {questions.length} câu hỏi
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
                      {questions.length === 0 ? (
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
                              Nhập đề trắc nghiệm từ file Word
                            </p>
                            <p className="truncate text-xs text-[#50635D]">
                              {isImportingDocx
                                ? "Đang đọc câu hỏi..."
                                : "Chọn file Word (.docx)"}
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
                                      : "Chọn file Word (.docx) để bổ sung"}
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
                                    Nhập lại đề trắc nghiệm từ file Word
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
                        className="flex flex-col items-center justify-center gap-1 self-start rounded-2xl border border-[#E2E8E4] bg-[#F7F9F7] px-5 py-3.5 text-xs font-bold text-[#1B3B2E] transition hover:bg-[#EDF6ED]"
                      >
                        <Download className="h-5 w-5" />
                        Tải file mẫu
                      </a>
                    </div>
                  </div>

                  <hr className="border-[#E2E8E4]" />

                  {/* 3. Đảo câu hỏi & Cơ cấu đề */}
                  <div className="space-y-3.5">
                    <h3 className="text-[15px] font-bold text-[#111827]">
                      3. Đảo câu hỏi & Cơ cấu 1 đề
                    </h3>

                    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E2E8E4] bg-[#F9FAFB] px-4 py-3">
                      <span className="text-sm font-medium text-[#111827]">
                        Đảo câu hỏi cho mỗi thí sinh
                      </span>
                      <input
                        type="checkbox"
                        checked={shuffleDraft}
                        onChange={(e) => setShuffleDraft(e.target.checked)}
                        className="h-4 w-4 accent-[#1B3B2E]"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[#111827]">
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
                          placeholder="Bắt buộc nhập (VD: 10)"
                          className="w-full rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                        />
                        {questions.length > 0 && (
                          <p className="mt-1 text-xs text-[#6B7280]">
                            Ngân hàng hiện có: {scPool} câu
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold text-[#111827]">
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
                          placeholder="Bắt buộc nhập (VD: 0)"
                          className="w-full rounded-xl border border-[#CFD8D3] bg-[#F9FAFB] px-3.5 py-2 text-sm outline-none focus:border-[#1B3B2E] focus:bg-white"
                        />
                        {questions.length > 0 && (
                          <p className="mt-1 text-xs text-[#6B7280]">
                            Ngân hàng hiện có: {tfPool} câu
                          </p>
                        )}
                      </div>
                    </div>

                    {questions.length > 0 && (
                      <div
                        className={`rounded-xl border p-3.5 text-xs ${
                          hasFilledCounts && draftTotal >= 1
                            ? "border-[#B7D8BA] bg-[#EDF6ED]"
                            : "border-[#FDE68A] bg-[#FFFBEB]"
                        }`}
                      >
                        {hasFilledCounts && draftTotal >= 1 ? (
                          <>
                            <p className="font-bold text-[#1B3B2E]">
                              Cơ cấu 1 đề: {draftTotal} câu ({draftSc} Trắc
                              nghiệm • {draftTf} Đúng / Sai)
                            </p>
                            {scorePerQuestion && (
                              <p className="mt-1 text-[#50635D]">
                                Điểm chia đều: {scorePerQuestion} điểm/câu (Đúng
                                / Sai chỉ được điểm khi đúng hết).
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="font-semibold text-[#92400E]">
                            Vui lòng nhập đầy đủ số câu hỏi trắc nghiệm và số
                            câu Đúng/Sai (tổng số câu mỗi kíp thi phải ≥ 1).
                          </p>
                        )}
                      </div>
                    )}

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
                  {questions.length} câu
                </span>
              </button>

              {questionListExpanded && (
                <div className="mt-3 space-y-3">
                  {questions.length === 0 ? (
                    <div className="rounded-2xl border border-[#E2E8E4] bg-white p-8 text-center text-sm text-[#6B7280]">
                      Chưa có câu hỏi nào được tải lên.
                    </div>
                  ) : (
                    questions.map((q, idx) => (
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
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              isTrueFalseQuestion(q)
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
                              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${
                                opt.isCorrect
                                  ? "border-[#86EFAC] bg-[#EDF6ED]"
                                  : isTrueFalseQuestion(q)
                                    ? "border-[#FCA5A5] bg-[#FEF2F2]"
                                    : "border-[#E5E7EB] bg-[#F9FAFB]"
                              }`}
                            >
                              <span
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                  opt.isCorrect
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
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    opt.isCorrect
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
                    ))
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
                  const evalResult = quizData
                    ? evaluateQuizSubmission(
                        quizData,
                        examQs,
                        assignment.maxScore
                      )
                    : null;
                  const effectiveScore = resolveSubmissionScore(
                    sub,
                    examConfig,
                    assignment.maxScore
                  );
                  const interviewDone = quizData?.interviewCompleted === true;
                  const interviewScore = quizData?.interviewScore;
                  const interviewCount = quizData?.interviewRecords.length ?? 0;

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
                  } else if (sub.fileUrl && sub.fileUrl.trim()) {
                    preview = `Tệp đính kèm: ${sub.fileUrl.trim()}`;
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
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                            effectiveScore != null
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
                      {sub.feedback && sub.feedback.trim() && (
                        <p className="mt-1 text-xs text-[#6B7280]">
                          Nhận xét: {sub.feedback.trim()}
                        </p>
                      )}
                      <p
                        className={`mt-1 text-xs font-semibold ${
                          interviewDone ? "text-[#15803D]" : "text-[#B45309]"
                        }`}
                      >
                        Vấn đáp:{" "}
                        {interviewDone
                          ? `Đã hoàn thành${
                              interviewScore != null
                                ? ` • Điểm: ${interviewScore}/${assignment.maxScore}`
                                : ""
                            }${interviewCount > 0 ? ` (${interviewCount} câu)` : ""}`
                          : "Chưa hoàn thành"}
                      </p>

                      <div className="mt-3 flex flex-wrap justify-end gap-2">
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
                          Xem bài làm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openGradeModal(sub, evalResult?.autoScore)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EDF6ED] px-3 py-1.5 text-xs font-bold text-[#1B3B2E] hover:bg-[#DBEDDB]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Nhận xét / Điểm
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
        {viewingSub && (() => {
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
                  {viewingSub.fileUrl && (
                    <p className="mt-2">Tệp đính kèm: {viewingSub.fileUrl}</p>
                  )}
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
