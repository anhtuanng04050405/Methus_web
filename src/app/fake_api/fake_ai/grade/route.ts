import { NextResponse } from "next/server";
import type {
  EssayGradeItem,
  EssayQuestion,
  EssaySubmissionItem,
} from "@/lib/models/exam";
import {
  applyEqualPointsToEssays,
  getEssayItemImages,
} from "@/lib/models/exam";
import type { InterviewQuestionRecord } from "@/lib/models/interview";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

interface GradeRequestBody {
  studentName: string;
  assignmentTitle: string;
  objectiveScore: number;
  objectiveMaxScore: number;
  vivaMaxScore: number;
  essayMaxScore: number;
  objectiveQuestionCount?: number;
  essayQuestions: EssayQuestion[];
  essayAnswers: EssaySubmissionItem[];
  vivaRecords: InterviewQuestionRecord[];
  vivaUnderstandingPct?: number | null;
}

function roundScore(val: number, max: number): number {
  const clamped = Math.max(0, Math.min(max, val));
  return Number((Math.round(clamped * 20) / 20).toFixed(2));
}

function buildFallbackGrade(body: GradeRequestBody): {
  aiSuggestedVivaScore: number;
  vivaAiRationale: string;
  items: EssayGradeItem[];
  overallFeedback: string;
} {
  const ansByNum = new Map<number, EssaySubmissionItem>();
  for (const a of body.essayAnswers ?? []) {
    ansByNum.set(a.questionNumber, a);
  }

  const vivaCount = body.vivaRecords?.length ?? 0;
  const vivaAvgPct =
    body.vivaUnderstandingPct ??
    (vivaCount > 0
      ? Math.round(
        (body.vivaRecords.reduce((acc, r) => {
          if (r.rating === "dat" || r.isCorrect === true) return acc + 1;
          if (r.rating === "kha") return acc + 0.75;
          return acc + 0.35;
        }, 0) /
          vivaCount) *
        100
      )
      : 0);

  // 1. Chấm riêng Phần 2 · Vấn đáp AI
  const vivaMax = Math.max(0, Number((body.vivaMaxScore ?? 0).toFixed(2)));
  const aiSuggestedVivaScore =
    vivaMax > 0
      ? roundScore((vivaAvgPct / 100) * vivaMax, vivaMax)
      : 0;

  const datCount = (body.vivaRecords ?? []).filter(
    (r) => r.rating === "dat" || r.isCorrect === true
  ).length;
  const vivaAiRationale =
    vivaCount === 0
      ? "Lý do AI: Chưa có dữ liệu trả lời Vấn đáp AI."
      : vivaAvgPct >= 85
        ? `Lý do AI: Sinh viên trả lời đạt ${datCount}/${vivaCount} câu (Hiểu bản chất ${vivaAvgPct}%), giải thích đúng trọng tâm toán học.`
        : vivaAvgPct >= 60
          ? `Lý do AI: Hiểu bản chất ${vivaAvgPct}% (${datCount}/${vivaCount} câu đạt). Một số ý giải thích còn ngắn, chưa nêu đủ điều kiện tổng quát.`
          : `Lý do AI: Mức độ hiểu bản chất mới đạt ${vivaAvgPct}%, nhiều câu trả lời còn ngắn hoặc chưa chứng minh được bản chất.`;

  // 2. Chấm riêng Phần 3 · Tự luận
  const scaledEssays =
    body.essayMaxScore > 0
      ? applyEqualPointsToEssays(body.essayQuestions, body.essayMaxScore)
      : body.essayQuestions;

  const offset = body.objectiveQuestionCount ?? 0;
  const items: EssayGradeItem[] = [];
  const weakNotes: string[] = [];
  const strongNotes: string[] = [];

  scaledEssays.forEach((eq, idx) => {
    const displayNum = offset > 0 ? offset + idx + 1 : eq.number;
    const ans = ansByNum.get(eq.number);
    const text = (ans?.ocrText ?? "").trim();
    const lower = text.toLowerCase();
    const label = `Câu ${displayNum} (Tự luận)`;

    const uploadedImgs = getEssayItemImages(ans);
    if (!text && uploadedImgs.length === 0) {
      items.push({
        questionNumber: eq.number,
        label,
        maxPoints: eq.maxPoints,
        aiSuggestedScore: 0,
        lecturerScore: 0,
        aiRationale:
          "Lý do AI: Sinh viên chưa tải ảnh bài làm hoặc chưa có nội dung lời giải tự luận.",
      });
      weakNotes.push(`chưa nộp lời giải Câu ${displayNum}`);
      return;
    }

    const qLower = `${eq.question} ${eq.topic}`.toLowerCase();

    if (
      qLower.includes("suy rộng") ||
      qLower.includes("1/x^2") ||
      qLower.includes("1 / x²")
    ) {
      const hasLim = /lim|giới hạn|b\s*→|b\s*->|b\s*\\to/i.test(text);
      const hasResult = /=\s*1|→\s*1|hội tụ/i.test(text);
      const hasMinusSign = /-1\/x|-\s*1\/x/i.test(text);

      if (hasResult && hasLim && hasMinusSign) {
        items.push({
          questionNumber: eq.number,
          label,
          maxPoints: eq.maxPoints,
          aiSuggestedScore: eq.maxPoints,
          lecturerScore: eq.maxPoints,
          aiRationale:
            "Lý do AI: Trình bày đúng định nghĩa giới hạn lim (b → +∞), tìm nguyên hàm -1/x chính xác và kết luận hội tụ về 1.",
        });
        strongNotes.push("tích phân suy rộng");
      } else if (hasResult) {
        const deducted = roundScore(eq.maxPoints * 0.7, eq.maxPoints);
        items.push({
          questionNumber: eq.number,
          label,
          maxPoints: eq.maxPoints,
          aiSuggestedScore: deducted,
          lecturerScore: deducted,
          aiRationale: !hasLim
            ? "Lý do AI: Đúng kết quả hội tụ về 1, nhưng trừ điểm trình bày vì thế trực tiếp cận ∞ mà thiếu bước lấy giới hạn lim (b → +∞)."
            : "Lý do AI: Đúng kết quả hội tụ về 1 nhưng cần rà soát lại dấu nguyên hàm (-1/x).",
        });
        weakNotes.push(
          "cách viết giới hạn lim (b → +∞) ở bài toán tích phân suy rộng"
        );
      } else {
        const partial = roundScore(eq.maxPoints * 0.5, eq.maxPoints);
        items.push({
          questionNumber: eq.number,
          label,
          maxPoints: eq.maxPoints,
          aiSuggestedScore: partial,
          lecturerScore: partial,
          aiRationale:
            "Lý do AI: Có hướng tìm nguyên hàm nhưng chưa chứng minh đầy đủ giới hạn và giá trị hội tụ.",
        });
      }
      return;
    }

    if (qLower.includes("x + 1") || qLower.includes("đổi biến")) {
      const hasSub = /u\s*=|du/i.test(lower);
      const hasBounds = /đổi cận|u\s*=\s*1|u\s*=\s*2|\[1,\s*2\]/i.test(lower);
      const hasAns = /8\/3|8\s*\/\s*3/i.test(lower);

      if (hasSub && hasBounds && hasAns) {
        items.push({
          questionNumber: eq.number,
          label,
          maxPoints: eq.maxPoints,
          aiSuggestedScore: eq.maxPoints,
          lecturerScore: eq.maxPoints,
          aiRationale:
            "Lý do AI: Đổi biến và đổi cận [1, 2] chuẩn xác, tính ra kết quả đúng 8/3.",
        });
        strongNotes.push("kỹ thuật đổi biến");
      } else {
        const score = roundScore(
          eq.maxPoints * (hasSub && hasAns ? 0.75 : 0.6),
          eq.maxPoints
        );
        items.push({
          questionNumber: eq.number,
          label,
          maxPoints: eq.maxPoints,
          aiSuggestedScore: score,
          lecturerScore: score,
          aiRationale:
            "Lý do AI: Đúng hướng đặt ẩn phụ nhưng thiếu hoặc chưa rõ bước đổi cận / rút gọn cuối.",
        });
      }
      return;
    }

    if (qLower.includes("từng phần") || qLower.includes("ln(x)")) {
      const hasCorrectRes =
        /\(e\^2\s*\+\s*1\)\/4|\(e²\s*\+\s*1\)\/4|e²\/4/i.test(text);
      const suggested = hasCorrectRes
        ? eq.maxPoints
        : roundScore(eq.maxPoints * 0.7, eq.maxPoints);
      items.push({
        questionNumber: eq.number,
        label,
        maxPoints: eq.maxPoints,
        aiSuggestedScore: suggested,
        lecturerScore: suggested,
        aiRationale: hasCorrectRes
          ? "Lý do AI: Chọn u = ln(x), dv = x dx chuẩn xác và tính đúng kết quả (e²+1)/4."
          : "Lý do AI: Đặt đúng công thức từng phần nhưng cần kiểm tra lại bước thay cận [1, e].",
      });
      if (hasCorrectRes) strongNotes.push("tích phân từng phần");
      return;
    }

    const textQuality = text.length > 45 ? 0.85 : text.length > 20 ? 0.7 : 0.5;
    const suggested = roundScore(eq.maxPoints * textQuality, eq.maxPoints);
    items.push({
      questionNumber: eq.number,
      label,
      maxPoints: eq.maxPoints,
      aiSuggestedScore: suggested,
      lecturerScore: suggested,
      aiRationale:
        textQuality >= 0.8
          ? "Lý do AI: Lời giải rõ bước biến đổi và đã được sinh viên xác nhận bản đọc OCR."
          : "Lý do AI: Lời giải còn ngắn gọn, giảng viên nên đối chiếu thêm ảnh gốc để chốt điểm.",
    });
  });

  const firstName =
    body.studentName.trim().split(/\s+/).slice(-1)[0] || "Sinh viên";
  const strongClause =
    strongNotes.length > 0
      ? `${firstName} nắm tốt ${strongNotes.join(" và ")}.`
      : `${firstName} đã hoàn thành các phần thi theo quy định.`;
  const weakClause =
    weakNotes.length > 0
      ? ` Cần rèn lại ${weakNotes.join("; ")}.`
      : vivaAvgPct < 70 && vivaCount > 0
        ? " Cần luyện giải thích rõ ràng hơn bản chất toán học khi trả lời phần Vấn đáp AI."
        : " Tiếp tục duy trì cách trình bày chặt chẽ và kiểm tra kỹ điều kiện công thức.";

  return {
    aiSuggestedVivaScore,
    vivaAiRationale,
    items,
    overallFeedback: `${strongClause}${weakClause}`,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GradeRequestBody;
    const fallback = buildFallbackGrade(body);

    if (
      GEMINI_API_KEY &&
      (body.essayQuestions.length > 0 || body.vivaMaxScore > 0)
    ) {
      const scaledEssays =
        body.essayMaxScore > 0
          ? applyEqualPointsToEssays(body.essayQuestions, body.essayMaxScore)
          : body.essayQuestions;

      const essayBlock = scaledEssays
        .map((eq) => {
          const ans = body.essayAnswers.find(
            (a) => a.questionNumber === eq.number
          );
          return `- Câu ${eq.number} (${eq.maxPoints}đ): ${eq.question}\n  Bản OCR SV xác nhận: ${ans?.ocrText || "(Chưa nộp)"}`;
        })
        .join("\n");

      const vivaBlock = (body.vivaRecords ?? [])
        .map(
          (r) =>
            `- Vấn đáp ${r.number}: ${r.question} | SV trả lời: ${r.studentAnswer || "(Trống)"} | AI nhận xét: ${r.aiFeedback || ""}`
        )
        .join("\n");

      const prompt = `Bạn là trợ lý chấm điểm cho Giảng viên đại học trên nền tảng Methus.
Sinh viên: ${body.studentName}
Đề thi: ${body.assignmentTitle}
1. Phần Trắc nghiệm & Đúng/Sai (đã khóa): ${body.objectiveScore}/${body.objectiveMaxScore}đ
2. Phần Vấn đáp AI (tối đa ${body.vivaMaxScore}đ, Hiểu bản chất ${body.vivaUnderstandingPct ?? "--"}%):
${vivaBlock || "(Không có)"}
3. Phần Tự luận (tối đa ${body.essayMaxScore}đ):
${essayBlock || "(Không có)"}

Hãy chấm ĐỘC LẬP Phần Vấn đáp AI (không vượt quá ${body.vivaMaxScore}đ) và từng câu Phần Tự luận (không vượt quá maxPoints của từng câu), ghi rõ "Lý do AI: ..." ngắn gọn 1 câu, và soạn nhận xét gửi sinh viên 2 câu tiếng Việt.
Trả về JSON:
{
  "aiSuggestedVivaScore": 1.5,
  "vivaAiRationale": "Lý do AI: ...",
  "items": [
    {
      "questionNumber": 11,
      "aiSuggestedScore": 1.0,
      "aiRationale": "Lý do AI: ..."
    }
  ],
  "overallFeedback": "..."
}`;

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json",
              },
            }),
          }
        );

        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text) as {
              aiSuggestedVivaScore?: number;
              vivaAiRationale?: string;
              items?: Array<{
                questionNumber: number;
                aiSuggestedScore: number;
                aiRationale: string;
              }>;
              overallFeedback?: string;
            };

            const mergedItems: EssayGradeItem[] = fallback.items.map((fb) => {
              const hit = parsed.items?.find(
                (it) => it.questionNumber === fb.questionNumber
              );
              if (!hit) return fb;
              const sc = roundScore(hit.aiSuggestedScore, fb.maxPoints);
              return {
                ...fb,
                aiSuggestedScore: sc,
                lecturerScore: sc,
                aiRationale: hit.aiRationale?.startsWith("Lý do AI:")
                  ? hit.aiRationale
                  : `Lý do AI: ${hit.aiRationale || fb.aiRationale}`,
              };
            });

            const vivaSc =
              typeof parsed.aiSuggestedVivaScore === "number"
                ? roundScore(parsed.aiSuggestedVivaScore, body.vivaMaxScore)
                : fallback.aiSuggestedVivaScore;

            return NextResponse.json({
              provider: "gemini",
              aiSuggestedVivaScore: vivaSc,
              vivaAiRationale: parsed.vivaAiRationale
                ? parsed.vivaAiRationale.startsWith("Lý do AI:")
                  ? parsed.vivaAiRationale
                  : `Lý do AI: ${parsed.vivaAiRationale}`
                : fallback.vivaAiRationale,
              items: mergedItems,
              overallFeedback:
                parsed.overallFeedback || fallback.overallFeedback,
            });
          }
        }
      } catch {
        // Fallback below
      }
    }

    return NextResponse.json({
      provider: "methus_rubric_engine",
      ...fallback,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo gợi ý chấm điểm AI.",
      },
      { status: 500 }
    );
  }
}
