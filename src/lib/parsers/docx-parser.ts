import JSZip from "jszip";
import type { EssayQuestion, ExamOption, ExamQuestion } from "../models/exam";

const QUESTION_HEADER_REGEX =
  /^(?:Câu|Cau|Question)(?:\s+(?:\d+|\?+|\.{2,})\s*[\.:\-\)]?|\s*[\.:\-\)]|\s*$)\s*(.*)$/i;

const OPTION_LINE_REGEX =
  /^\s*(\*)?\s*([A-Ha-h])\s*(\*)?\s*[\.:\)]\s*(\*)?\s*(.*)$/;

const BARE_TRUE_FALSE_LINE_REGEX =
  /^\s*(\*)?\s*(Đúng|Dung|Sai|True|False)\s*(\*)?\s*$/i;

const TRUE_FALSE_STEM_HINT_REGEX =
  /(?:đúng\s*[/\-]?\s*sai|đúng\s+hay\s+sai|\[đs\]|\(đ\/s\)|true\s*\/\s*false|chọn\s+tất\s+cả\s+đáp\s+án\s+đúng)/i;

const TRAILING_TRUE_TAG_REGEX =
  /(?:\s*[\[\(]\s*(?:Đúng|Dung|Đ|True)\s*[\]\)]|\s*[-–:]\s*(?:Đúng|True))\s*$/i;

const TRAILING_FALSE_TAG_REGEX =
  /(?:\s*[\[\(]\s*(?:Sai|S|False)\s*[\]\)]|\s*[-–:]\s*(?:Sai|False))\s*$/i;

/**
 * Nhận diện thẻ Tự luận trong file Word theo quy ước của `cauhoi_mau.docx`:
 * VD: `Câu 2. _TL_ Nhập câu hỏi tự luận ở đây`
 *     `Câu 2. [TL] ...` hoặc `Câu 2. [Tự luận] ...`
 */
const ESSAY_MARKER_REGEX =
  /(?:^|\s)(?:_TL_|_Tự\s*luận_|\[TL\]|\(TL\)|\[Tự\s*luận\]|\(Tự\s*luận\))\s*/i;

export interface ParsedDocxExam {
  questions: ExamQuestion[];
  essayQuestions: EssayQuestion[];
}

function inferEssayTopicFromText(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("suy rộng") || lower.includes("\\infty")) {
    return "TÍCH PHÂN SUY RỘNG";
  }
  if (lower.includes("từng phần")) {
    return "TÍCH PHÂN TỪNG PHẦN";
  }
  if (lower.includes("đổi biến") || lower.includes("ẩn phụ")) {
    return "TÍCH PHÂN ĐỔI BIẾN";
  }
  if (lower.includes("tích phân") || lower.includes("\\int")) {
    return "TÍCH PHÂN & ỨNG DỤNG";
  }
  if (lower.includes("giới hạn") || lower.includes("\\lim")) {
    return "GIỚI HẠN HÀM SỐ";
  }
  if (lower.includes("đạo hàm") || lower.includes("vi phân")) {
    return "ĐẠO HÀM & VI PHÂN";
  }
  if (lower.includes("chuỗi") || lower.includes("\\sum")) {
    return "CHUỖI SỐ & HỘI TỤ";
  }
  if (lower.includes("ma trận") || lower.includes("định thức")) {
    return "ĐẠI SỐ TUYẾN TÍNH";
  }
  if (lower.includes("xác suất")) {
    return "XÁC SUẤT THỐNG KÊ";
  }
  return "TỰ LUẬN VIẾT TAY";
}

function cleanEssayStem(rawStem: string): string {
  return rawStem
    .replace(ESSAY_MARKER_REGEX, " ")
    .replace(/^[\-–:\.]+\s*/, "")
    .trim();
}

/**
 * Tự động chia điểm hợp lý cho các câu Tự luận `_TL_` không ghi rõ điểm `(Xđ)` trong file Word.
 */
export function assignDefaultEssayPoints(
  essays: EssayQuestion[],
  hasObjectiveQuestions: boolean,
  totalMaxScore = 10
): EssayQuestion[] {
  if (essays.length === 0) return [];
  const targetEssayPool = hasObjectiveQuestions
    ? Number((totalMaxScore * 0.5).toFixed(2))
    : totalMaxScore;
  const perQuestion = Number(
    Math.max(0.5, Math.round((targetEssayPool / essays.length) * 4) / 4).toFixed(
      2
    )
  );
  return essays.map((eq) => ({
    ...eq,
    maxPoints: eq.maxPoints > 0 ? eq.maxPoints : perQuestion,
  }));
}

/**
 * Đọc đầy đủ ngân hàng câu hỏi Trắc nghiệm, Đúng/Sai và Tự luận (`_TL_`)
 * từ file Word `.docx` theo đúng quy ước của `cauhoi_mau.docx`.
 */
export async function parseExamFromDocx(
  buffer: ArrayBuffer,
  options?: {
    startQuestionNumber?: number;
    startEssayNumber?: number;
    maxScore?: number;
  }
): Promise<ParsedDocxExam> {
  const startNumber = options?.startQuestionNumber ?? 1;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(
      "File không đúng định dạng Word (.docx). Vui lòng tải file mẫu cauhoi_mau.docx."
    );
  }

  const docEntry = zip.file("word/document.xml");
  if (!docEntry) {
    throw new Error(
      "Không tìm thấy nội dung văn bản (word/document.xml) trong file .docx."
    );
  }

  const xmlText = await docEntry.async("string");
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, "application/xml");
  if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("Không thể đọc cấu trúc XML của file Word (.docx).");
  }

  const lines: string[] = [];
  const paragraphs = Array.from(xmlDoc.getElementsByTagName("*")).filter(
    (el) => el.localName === "p"
  );

  for (const p of paragraphs) {
    let bufferStr = "";
    const walker = xmlDoc.createTreeWalker(p, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode() as Element | null;
    while (node) {
      if (node.localName === "t") {
        bufferStr += node.textContent ?? "";
      } else if (node.localName === "br") {
        bufferStr += "\n";
      } else if (node.localName === "tab") {
        bufferStr += " ";
      }
      node = walker.nextNode() as Element | null;
    }

    for (const subLine of bufferStr.split("\n")) {
      const trimmed = subLine.trim();
      if (trimmed.length > 0) {
        lines.push(trimmed);
      }
    }
  }

  const questions: ExamQuestion[] = [];
  const rawEssays: string[] = [];

  let inQuestion = false;
  let isEssayCurrent = false;
  const currentStemParts: string[] = [];
  let currentOptions: ExamOption[] = [];
  let hasExplicitTrueFalseTag = false;

  const flushQuestion = () => {
    if (!inQuestion && currentStemParts.length === 0) return;
    const stem = currentStemParts.join("\n").trim();

    if (stem.length > 0) {
      const hasEssayTag = isEssayCurrent || ESSAY_MARKER_REGEX.test(stem);

      if (hasEssayTag && currentOptions.length === 0) {
        const cleanStem = cleanEssayStem(stem);
        if (cleanStem.length > 0) {
          rawEssays.push(cleanStem);
        }
      } else if (currentOptions.length > 0) {
        const correctCount = currentOptions.filter((o) => o.isCorrect).length;
        const isTrueFalse =
          hasExplicitTrueFalseTag ||
          correctCount > 1 ||
          TRUE_FALSE_STEM_HINT_REGEX.test(stem);

        questions.push({
          number: startNumber + questions.length,
          question: stem,
          options: [...currentOptions],
          type: isTrueFalse ? "trueFalse" : "singleChoice",
        });
      }
    }

    inQuestion = false;
    isEssayCurrent = false;
    currentStemParts.length = 0;
    currentOptions = [];
    hasExplicitTrueFalseTag = false;
  };

  for (const line of lines) {
    const qMatch = QUESTION_HEADER_REGEX.exec(line);
    if (qMatch) {
      flushQuestion();
      inQuestion = true;
      const firstStem = (qMatch[1] ?? "").trim();
      if (ESSAY_MARKER_REGEX.test(firstStem)) {
        isEssayCurrent = true;
      }
      if (firstStem.length > 0) {
        currentStemParts.push(firstStem);
      }
      continue;
    }

    if (isEssayCurrent) {
      currentStemParts.push(line);
      continue;
    }

    const optMatch = OPTION_LINE_REGEX.exec(line);
    if (optMatch && (inQuestion || currentStemParts.length > 0)) {
      const hasStar =
        optMatch[1] === "*" || optMatch[3] === "*" || optMatch[4] === "*";
      const label = (optMatch[2] ?? "").toUpperCase();
      let optionText = (optMatch[5] ?? "").trim();
      const startsWithStar = optionText.startsWith("*");
      if (startsWithStar) {
        optionText = optionText.slice(1).trim();
      }
      let isCorrect = hasStar || startsWithStar;
      if (TRAILING_TRUE_TAG_REGEX.test(optionText)) {
        isCorrect = true;
        hasExplicitTrueFalseTag = true;
        optionText = optionText.replace(TRAILING_TRUE_TAG_REGEX, "").trim();
      } else if (TRAILING_FALSE_TAG_REGEX.test(optionText)) {
        isCorrect = false;
        hasExplicitTrueFalseTag = true;
        optionText = optionText.replace(TRAILING_FALSE_TAG_REGEX, "").trim();
      }
      currentOptions.push({ label, text: optionText, isCorrect });
      continue;
    }

    const bareTfMatch = BARE_TRUE_FALSE_LINE_REGEX.exec(line);
    if (bareTfMatch && (inQuestion || currentStemParts.length > 0)) {
      const hasStar = bareTfMatch[1] === "*" || bareTfMatch[3] === "*";
      const rawWord = (bareTfMatch[2] ?? "").trim();
      const nextLabel = String.fromCharCode(65 + currentOptions.length);
      hasExplicitTrueFalseTag = true;
      currentOptions.push({
        label: nextLabel,
        text: rawWord,
        isCorrect: hasStar,
      });
      continue;
    }

    if (
      currentOptions.length === 0 &&
      (inQuestion || currentStemParts.length > 0)
    ) {
      if (ESSAY_MARKER_REGEX.test(line)) {
        isEssayCurrent = true;
      }
      currentStemParts.push(line);
    }
  }

  flushQuestion();

  const startEssayNum =
    options?.startEssayNumber ?? startNumber + questions.length;
  const maxScore = options?.maxScore ?? 10;

  const builtEssays: EssayQuestion[] = rawEssays.map((stem, idx) => ({
    number: startEssayNum + idx,
    topic: inferEssayTopicFromText(stem),
    question: stem,
    maxPoints: 0,
    rubricHint: null,
  }));

  const essayQuestions = assignDefaultEssayPoints(
    builtEssays,
    questions.length > 0,
    maxScore
  );

  return { questions, essayQuestions };
}

/**
 * Tương thích ngược: chỉ trả về danh sách câu Trắc nghiệm & Đúng/Sai.
 */
export async function parseQuestionsFromDocx(
  buffer: ArrayBuffer,
  startNumber = 1
): Promise<ExamQuestion[]> {
  const parsed = await parseExamFromDocx(buffer, {
    startQuestionNumber: startNumber,
  });
  return parsed.questions;
}

export function renumberExamQuestions(questions: ExamQuestion[]): ExamQuestion[] {
  return questions.map((q, idx) => ({
    ...q,
    number: idx + 1,
  }));
}

export function renumberEssayQuestions(
  essays: EssayQuestion[],
  startNumber = 1
): EssayQuestion[] {
  return essays.map((eq, idx) => ({
    ...eq,
    number: startNumber + idx,
  }));
}
