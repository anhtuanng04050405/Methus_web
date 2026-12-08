import JSZip from "jszip";

/**
 * Đọc danh sách mã số sinh viên (chỉ gồm chữ số) từ file Excel `.xlsx`
 * theo đúng quy tắc của `demo_app/lib/utils/student_excel_parser.dart`.
 */
export async function parseStudentCodesFromXlsx(
  buffer: ArrayBuffer
): Promise<string[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(
      "File không đúng định dạng Excel (.xlsx). Vui lòng tải file mẫu để tham khảo."
    );
  }

  const sharedStrings = await readSharedStrings(zip);

  const sheetNames = Object.keys(zip.files)
    .filter(
      (name) =>
        !zip.files[name].dir &&
        name.startsWith("xl/worksheets/sheet") &&
        name.endsWith(".xml")
    )
    .sort();

  if (sheetNames.length === 0) {
    throw new Error("Không tìm thấy trang tính hợp lệ trong file Excel (.xlsx).");
  }

  const firstSheetText = await zip.file(sheetNames[0])!.async("string");
  const parser = new DOMParser();
  const sheetDoc = parser.parseFromString(firstSheetText, "application/xml");
  if (sheetDoc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("Không thể đọc dữ liệu từ trang tính Excel (.xlsx).");
  }

  const seen = new Set<string>();
  const codes: string[] = [];

  const cells = Array.from(sheetDoc.getElementsByTagName("*")).filter(
    (el) => el.localName === "c"
  );
  for (const cell of cells) {
    const rawValue = extractCellText(cell, sharedStrings);
    const normalized = normalizeStudentCode(rawValue);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      codes.push(normalized);
    }
  }

  return codes;
}

async function readSharedStrings(zip: JSZip): Promise<string[]> {
  const entry = zip.file("xl/sharedStrings.xml");
  if (!entry) return [];
  try {
    const text = await entry.async("string");
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "application/xml");
    const sis = Array.from(doc.getElementsByTagName("*")).filter(
      (el) => el.localName === "si"
    );
    return sis.map((si) =>
      Array.from(si.getElementsByTagName("*"))
        .filter((el) => el.localName === "t")
        .map((t) => t.textContent ?? "")
        .join("")
    );
  } catch {
    return [];
  }
}

function extractCellText(cell: Element, sharedStrings: string[]): string {
  const type = cell.getAttribute("t");
  if (type === "inlineStr") {
    return Array.from(cell.getElementsByTagName("*"))
      .filter((el) => el.localName === "t")
      .map((t) => t.textContent ?? "")
      .join("")
      .trim();
  }

  const valueEl = Array.from(cell.children).find((el) => el.localName === "v");
  if (!valueEl) return "";
  const raw = (valueEl.textContent ?? "").trim();

  if (type === "s") {
    const index = Number.parseInt(raw, 10);
    if (!Number.isNaN(index) && index >= 0 && index < sharedStrings.length) {
      return sharedStrings[index].trim();
    }
    return "";
  }

  return raw;
}

function normalizeStudentCode(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;

  if (/^[0-9]+\.0+$/.test(value)) {
    value = value.split(".")[0];
  }
  if (!/^[0-9]+$/.test(value)) {
    return null;
  }
  return value;
}
