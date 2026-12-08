import { NextResponse } from "next/server";
import {
  type EssaySubmissionItem,
  type ExamQuestion,
  type VivaExamItem,
  getEssayItemImages,
} from "@/lib/models/exam";
import type {
  InterviewQuestionRecord,
  InterviewRating,
} from "@/lib/models/interview";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

interface VivaInitRequest {
  action: "init";
  assignmentTitle: string;
  questions: ExamQuestion[];
  answers: Record<string, string>;
  trueFalseAnswers: Record<string, Record<string, boolean>>;
}

interface VivaEvaluateBatchRequest {
  action: "evaluate_batch";
  items: VivaExamItem[];
  mcAnswers: Record<string, string>;
  tfAnswers: Record<string, Record<string, boolean>>;
  /** Dữ liệu tự luận viết tay (nhiều ảnh + OCR) cho các câu làm sai */
  essaySubmissions?: Record<string, EssaySubmissionItem>;
  /** Dự phòng chuỗi text cũ */
  essayAnswers?: Record<string, string>;
}

function summarizeStudentChoice(
  q: ExamQuestion,
  answers: Record<string, string>,
  tfAnswers: Record<string, Record<string, boolean>>
): string {
  if (q.type === "trueFalse") {
    const tf = tfAnswers[String(q.number)] ?? {};
    const parts = Object.entries(tf)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}: ${v ? "Đúng" : "Sai"}`);
    return parts.length > 0 ? parts.join(", ") : "Chưa chọn";
  }
  const picked = answers[String(q.number)];
  if (!picked) return "Chưa chọn";
  const opt = q.options.find(
    (o) => o.label.toUpperCase() === picked.toUpperCase()
  );
  return opt ? `${opt.label}. ${opt.text}` : picked;
}

function isStudentCorrectOnQuestion(
  q: ExamQuestion,
  answers: Record<string, string>,
  tfAnswers: Record<string, Record<string, boolean>>
): boolean {
  if (q.type === "trueFalse") {
    const tf = tfAnswers[String(q.number)];
    if (!tf || q.options.length === 0) return false;
    return q.options.every(
      (opt) => tf[opt.label.trim().toUpperCase()] === opt.isCorrect
    );
  }
  const picked = answers[String(q.number)]?.trim().toUpperCase();
  if (!picked) return false;
  const right = q.options
    .find((o) => o.isCorrect)
    ?.label.trim()
    .toUpperCase();
  return Boolean(right && picked === right);
}

function formatCorrectAnswerText(q: ExamQuestion): string {
  if (q.type === "trueFalse") {
    return q.options
      .map((opt) => `${opt.label}: ${opt.isCorrect ? "Đúng" : "Sai"}`)
      .join(" | ");
  }
  const right = q.options.find((o) => o.isCorrect);
  return right ? `${right.label}. ${right.text}` : "";
}

/**
 * Sinh đề Vấn đáp AI 2 phần:
 * - Phần I: Toàn bộ câu làm ĐÚNG ở Phần I & II -> giữ dạng Trắc nghiệm / Đúng-Sai (demo hỏi lại chính câu đã hỏi; AI backend sẽ thay số).
 * - Phần II: Toàn bộ câu làm SAI ở Phần I & II -> chuyển thành Tự luận viết tay (giống Phần III: tải nhiều ảnh + OCR):
 *     + Nếu câu gốc là Trắc nghiệm: ẩn đáp án A/B/C/D để SV tự giải viết tay.
 *     + Nếu câu gốc là Đúng/Sai: giữ đầy đủ các ý (thường 4 ý A/B/C/D) để SV làm tự luận giải thích cả 4 ý.
 */
function buildTwoPartVivaExam(req: VivaInitRequest): VivaExamItem[] {
  const qs = req.questions ?? [];
  const correctItems: VivaExamItem[] = [];
  const wrongItems: VivaExamItem[] = [];

  qs.forEach((q, idx) => {
    const displayNum = idx + 1;
    const isCorrect = isStudentCorrectOnQuestion(
      q,
      req.answers ?? {},
      req.trueFalseAnswers ?? {}
    );
    const step1Summary = summarizeStudentChoice(
      q,
      req.answers ?? {},
      req.trueFalseAnswers ?? {}
    );
    const expectedAnswer = formatCorrectAnswerText(q);

    if (isCorrect) {
      correctItems.push({
        number: 0,
        sourceQuestionNumber: displayNum,
        sourceQuestionType: q.type,
        mode: "repeat_objective",
        questionType: q.type,
        topic: "",
        question: q.question,
        options: q.options,
        expectedAnswer,
        studentStep1Summary: step1Summary,
      });
    } else {
      const isTf = q.type === "trueFalse";
      wrongItems.push({
        number: 0,
        sourceQuestionNumber: displayNum,
        sourceQuestionType: q.type,
        mode: "convert_essay",
        questionType: "essay",
        topic: isTf
          ? `Tự luận ${q.options.length} ý (Đúng/Sai)`
          : "Tự luận viết tay",
        question: q.question,
        // Câu Đúng/Sai làm sai -> giữ toàn bộ 4 ý để sinh viên trình bày tự luận từng ý!
        options: isTf ? q.options : [],
        expectedAnswer,
        studentStep1Summary: step1Summary,
      });
    }
  });

  return [...correctItems, ...wrongItems].map((item, idx) => ({
    ...item,
    number: idx + 1,
  }));
}

async function evaluateEssayBatchWithGemini(
  essays: Array<{ item: VivaExamItem; answer: string; imageCount: number }>
): Promise<Map<
  number,
  {
    isCorrect: boolean;
    rating: InterviewRating;
    aiFeedback: string;
    weight: number;
  }
> | null> {
  if (!GEMINI_API_KEY || essays.length === 0) return null;
  try {
    const block = essays
      .map(({ item, answer, imageCount }) => {
        const subLines =
          item.sourceQuestionType === "trueFalse" && item.options.length > 0
            ? `\n  Các ý bắt buộc giải tự luận:\n${item.options.map((o) => `    ${o.label}. ${o.text}`).join("\n")}`
            : "";
        return `- Câu ${item.number}: ${item.question}${subLines}\n  Đáp án chuẩn: ${item.expectedAnswer}\n  Ảnh viết tay đã nộp: ${imageCount} ảnh\n  Bản đọc OCR tự luận SV xác nhận: ${answer || "(Bỏ trống)"}`;
      })
      .join("\n");

    const prompt = `Bạn là Gia sư AI chấm phần Vấn đáp chuyển tự luận viết tay của nền tảng Methus.
Chấm từng câu sau và trả về JSON mảng:
${block}

Định dạng JSON:
{
  "results": [
    {
      "number": 1,
      "isCorrect": true,
      "rating": "dat" | "kha" | "can_cai_thien",
      "aiFeedback": "Nhận xét ngắn gọn 1 câu bằng tiếng Việt",
      "weight": 0.0_to_1.0
    }
  ]
}`;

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
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as {
      results?: Array<{
        number: number;
        isCorrect: boolean;
        rating: InterviewRating;
        aiFeedback: string;
        weight: number;
      }>;
    };
    if (!Array.isArray(parsed.results)) return null;
    const map = new Map<
      number,
      {
        isCorrect: boolean;
        rating: InterviewRating;
        aiFeedback: string;
        weight: number;
      }
    >();
    for (const r of parsed.results) {
      const rating: InterviewRating =
        r.rating === "dat" || r.rating === "kha" || r.rating === "can_cai_thien"
          ? r.rating
          : r.isCorrect
            ? "dat"
            : "can_cai_thien";
      map.set(r.number, {
        isCorrect: Boolean(r.isCorrect),
        rating,
        aiFeedback: r.aiFeedback || "",
        weight:
          typeof r.weight === "number"
            ? Math.max(0, Math.min(1, r.weight))
            : rating === "dat"
              ? 1
              : rating === "kha"
                ? 0.7
                : 0.25,
      });
    }
    return map;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as
      | VivaInitRequest
      | VivaEvaluateBatchRequest;

    if (body.action === "init") {
      const items = buildTwoPartVivaExam(body);
      return NextResponse.json({
        provider: "methus_two_part_viva",
        items,
      });
    }

    if (body.action === "evaluate_batch") {
      const items = body.items ?? [];
      const mcAnswers = body.mcAnswers ?? {};
      const tfAnswers = body.tfAnswers ?? {};
      const essaySubmissions = body.essaySubmissions ?? {};
      const legacyEssayAnswers = body.essayAnswers ?? {};

      const essayItemsForAi = items
        .filter((it) => it.mode === "convert_essay")
        .map((item) => {
          const sub = essaySubmissions[String(item.number)];
          const imgs = getEssayItemImages(sub);
          const text = (
            sub?.ocrText ??
            legacyEssayAnswers[String(item.number)] ??
            ""
          ).trim();
          return {
            item,
            answer: text,
            imageCount: imgs.length,
          };
        });

      const geminiEssayMap = await evaluateEssayBatchWithGemini(essayItemsForAi);

      let totalWeight = 0;
      const records: InterviewQuestionRecord[] = items.map((item) => {
        const key = String(item.number);

        // Phần I: Câu làm đúng -> kiểm tra lại Trắc nghiệm / Đúng-Sai (thay số)
        if (item.mode === "repeat_objective") {
          if (item.questionType === "trueFalse") {
            const tf = tfAnswers[key] ?? {};
            const totalOpts = item.options.length;
            let matched = 0;
            for (const opt of item.options) {
              if (tf[opt.label.trim().toUpperCase()] === opt.isCorrect) {
                matched++;
              }
            }
            const answeredOpts = Object.keys(tf).length;
            const studentAnsStr =
              answeredOpts > 0
                ? Object.entries(tf)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([k, v]) => `${k}: ${v ? "Đúng" : "Sai"}`)
                    .join(", ")
                : "Chưa chọn";

            const isAllRight = totalOpts > 0 && matched === totalOpts;
            const weight = totalOpts > 0 ? matched / totalOpts : 0;
            totalWeight += weight;

            const rating: InterviewRating = isAllRight
              ? "dat"
              : weight >= 0.5
                ? "kha"
                : "can_cai_thien";

            return {
              number: item.number,
              mode: "repeat_objective",
              sourceQuestionType: "trueFalse",
              topic: null,
              question: item.question,
              studentAnswer: studentAnsStr,
              expectedAnswer: item.expectedAnswer,
              isCorrect: isAllRight,
              rating,
              sourceQuestions: [item.sourceQuestionNumber],
              aiFeedback: isAllRight
                ? "SV làm lại đúng toàn bộ ý ở câu kiểm tra thay số."
                : answeredOpts === 0
                  ? "SV bỏ trống câu kiểm tra lại."
                  : `SV chỉ đúng ${matched}/${totalOpts} ý khi làm lại (cần kiểm tra nguy cơ đoán mò ở Phần I/II).`,
            };
          }

          // Trắc nghiệm 1 đáp án
          const picked = mcAnswers[key]?.trim().toUpperCase() || "";
          const pickedOpt = item.options.find(
            (o) => o.label.trim().toUpperCase() === picked
          );
          const rightOpt = item.options.find((o) => o.isCorrect);
          const isRight = Boolean(
            picked &&
              rightOpt &&
              picked === rightOpt.label.trim().toUpperCase()
          );
          totalWeight += isRight ? 1 : 0;

          return {
            number: item.number,
            mode: "repeat_objective",
            sourceQuestionType: "singleChoice",
            topic: null,
            question: item.question,
            studentAnswer: pickedOpt
              ? `Chọn ${pickedOpt.label}. ${pickedOpt.text}`
              : picked
                ? `Chọn ${picked}`
                : "Chưa chọn",
            expectedAnswer: item.expectedAnswer,
            isCorrect: isRight,
            rating: isRight ? "dat" : "can_cai_thien",
            sourceQuestions: [item.sourceQuestionNumber],
            aiFeedback: isRight
              ? "SV chọn lại chính xác ở câu kiểm tra thay số, xác nhận hiểu bản chất."
              : picked
                ? "SV chọn sai khi kiểm tra lại (nghi ngờ đoán mò ở Phần I)."
                : "SV chưa chọn đáp án cho câu kiểm tra lại.",
          };
        }

        // Phần II: Câu làm sai -> chuyển sang Tự luận viết tay (nhiều ảnh + OCR)
        const essaySub = essaySubmissions[key];
        const uploadedImages = getEssayItemImages(essaySub);
        const ocrText = (
          essaySub?.ocrText ??
          legacyEssayAnswers[key] ??
          ""
        ).trim();
        const isTfEssay =
          item.sourceQuestionType === "trueFalse" && item.options.length > 0;
        const subStatements = isTfEssay
          ? item.options.map((o) => ({ label: o.label, text: o.text }))
          : undefined;

        const studentDisplayAnswer =
          ocrText ||
          (uploadedImages.length > 0
            ? `(Đã nộp ${uploadedImages.length} ảnh viết tay)`
            : "");

        const aiHit = geminiEssayMap?.get(item.number);

        if (aiHit) {
          totalWeight += aiHit.weight;
          return {
            number: item.number,
            mode: "convert_essay",
            sourceQuestionType: item.sourceQuestionType ?? "singleChoice",
            subStatements,
            topic: item.topic || null,
            question: item.question,
            studentAnswer: studentDisplayAnswer,
            images: uploadedImages,
            ocrText: ocrText || null,
            ocrConfidence: essaySub?.ocrConfidence ?? null,
            ocrStatus: essaySub?.ocrStatus ?? null,
            studentEditedOcr: essaySub?.studentEditedOcr ?? false,
            expectedAnswer: item.expectedAnswer,
            isCorrect: aiHit.isCorrect,
            rating: aiHit.rating,
            sourceQuestions: [item.sourceQuestionNumber],
            aiFeedback: aiHit.aiFeedback,
          };
        }

        // Chế độ demo fallback khi chưa cấu hình GEMINI_API_KEY
        const hasImages = uploadedImages.length > 0;
        const wordCount = ocrText.split(/\s+/).filter(Boolean).length;
        const hasMathContent = /[=+\-*/^√∫π0-9]/.test(ocrText);
        let rating: InterviewRating;
        let isCorrect: boolean;
        let weight: number;
        let aiFeedback: string;

        if (!hasImages && !ocrText) {
          rating = "can_cai_thien";
          isCorrect = false;
          weight = 0;
          aiFeedback = isTfEssay
            ? `SV chưa tải ảnh bài làm tự luận cho ${item.options.length} ý của câu Đúng/Sai này.`
            : "SV chưa tải ảnh bài làm tự luận cho câu làm sai này.";
        } else if (
          hasImages &&
          essaySub?.ocrStatus === "confirmed" &&
          (wordCount >= 10 || (wordCount >= 4 && hasMathContent))
        ) {
          rating = "dat";
          isCorrect = true;
          weight = 0.9;
          aiFeedback = isTfEssay
            ? `SV đã nộp ${uploadedImages.length} ảnh viết tay và xác nhận bản đọc OCR cho bài tự luận ${item.options.length} ý Đúng/Sai; Giảng viên đối chiếu ảnh gốc để chốt điểm.`
            : `SV đã nộp ${uploadedImages.length} ảnh viết tay và xác nhận bản đọc OCR đầy đủ; Giảng viên đối chiếu ảnh gốc để chốt điểm.`;
        } else if (hasImages || wordCount >= 4) {
          rating = "kha";
          isCorrect = true;
          weight = 0.7;
          aiFeedback = `SV đã nộp ${uploadedImages.length} ảnh viết tay${essaySub?.ocrStatus === "needs_review" ? " (chưa bấm xác nhận bản đọc OCR)" : ""}; cần Giảng viên đối chiếu thêm ảnh gốc.`;
        } else {
          rating = "can_cai_thien";
          isCorrect = false;
          weight = 0.25;
          aiFeedback =
            "Nội dung lời giải tự luận còn rất ngắn, chưa đủ bước biến đổi để chứng minh kết quả.";
        }

        totalWeight += weight;

        return {
          number: item.number,
          mode: "convert_essay",
          sourceQuestionType: item.sourceQuestionType ?? "singleChoice",
          subStatements,
          topic: item.topic || null,
          question: item.question,
          studentAnswer: studentDisplayAnswer,
          images: uploadedImages,
          ocrText: ocrText || null,
          ocrConfidence: essaySub?.ocrConfidence ?? null,
          ocrStatus: essaySub?.ocrStatus ?? null,
          studentEditedOcr: essaySub?.studentEditedOcr ?? false,
          expectedAnswer: item.expectedAnswer,
          isCorrect,
          rating,
          sourceQuestions: [item.sourceQuestionNumber],
          aiFeedback,
        };
      });

      const understandingPct =
        items.length > 0 ? Math.round((totalWeight / items.length) * 100) : 0;

      return NextResponse.json({
        provider: geminiEssayMap ? "gemini" : "methus_two_part_viva",
        records,
        understandingPct,
      });
    }

    return NextResponse.json(
      { error: "Action không hợp lệ cho API Vấn đáp AI." },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Lỗi xử lý hệ thống Vấn đáp AI.",
      },
      { status: 500 }
    );
  }
}
