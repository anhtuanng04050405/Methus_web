import { getSupabaseClient } from "../supabase/client";

const DEFAULT_ESSAY_BUCKET = "essay-submissions";

function resolveEssayStorageBucket(): string {
  const raw = (process.env.NEXT_PUBLIC_ESSAY_STORAGE_BUCKET ?? "").trim();
  if (
    !raw ||
    raw === "NEXT_PUBLIC_ESSAY_STORAGE_BUCKET" ||
    /\s/.test(raw)
  ) {
    return DEFAULT_ESSAY_BUCKET;
  }
  return raw;
}

export const ESSAY_STORAGE_BUCKET = resolveEssayStorageBucket();

/**
 * Nếu bucket chưa tồn tại hoặc chưa bật RLS trên Supabase, ghi nhớ trong phiên hiện tại
 * để các ảnh tiếp theo không phải chờ lỗi mạng lặp lại trên từng ảnh.
 */
let cachedBucketFailureReason: string | null = null;
let activeWorkingBucket: string = ESSAY_STORAGE_BUCKET;

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB raw limit
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
]);

export interface EssayUploadResult {
  imageUrl: string;
  storagePath: string | null;
  storageProvider: "supabase" | "inline_fallback";
  fileName: string;
  fileSizeBytes: number;
  previewBase64: string;
  bucketWarning?: string;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
}

function dataUrlToBlob(dataUrl: string, fallbackType = "image/jpeg"): Blob {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return new Blob([], { type: fallbackType });
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = /data:([^;]+);base64/i.exec(header);
  const mime = mimeMatch?.[1] || fallbackType;
  const binary = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () =>
      reject(new Error("Không thể đọc tệp ảnh từ thiết bị."));
    reader.readAsDataURL(file);
  });
}

function renderScaledJpeg(
  img: HTMLImageElement,
  maxDim: number,
  quality: number
): string | null {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (!width || !height) return null;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Nén và chuẩn hoá kích thước ảnh chụp điện thoại (1 lượt encode JPEG duy nhất,
 * tối đa 1280px, JPEG 0.78) để vừa rõ nét cho AI OCR công thức toán, vừa tải lên nhanh.
 */
async function compressImageFile(
  file: File,
  compactMode = false
): Promise<{ blob: Blob; dataUrl: string; img?: HTMLImageElement }> {
  if (typeof window === "undefined") {
    const dataUrl = await readFileAsDataUrl(file);
    return { blob: file, dataUrl };
  }

  const maxDim = compactMode ? 960 : 1280;
  const quality = compactMode ? 0.68 : 0.78;
  const objectUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(file)
      : null;

  try {
    const src = objectUrl ?? (await readFileAsDataUrl(file));
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = src;
    });

    if (img) {
      const dataUrl = renderScaledJpeg(img, maxDim, quality);
      if (dataUrl) {
        const blob = dataUrlToBlob(dataUrl, "image/jpeg");
        return { blob, dataUrl, img };
      }
    }

    const fallbackDataUrl = await readFileAsDataUrl(file);
    return { blob: file, dataUrl: fallbackDataUrl };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function isPermanentStorageConfigError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("bucket not found") ||
    lower.includes("row-level security") ||
    lower.includes("new row violates") ||
    lower.includes("permission denied") ||
    lower.includes("unauthorized")
  );
}

/**
 * Tạo ảnh nháp viết tay dạng PNG từ nội dung công thức (hỗ trợ demo nhanh tại Hackathon
 * khi không có sẵn ảnh chụp bài làm trên máy).
 */
export async function generateDemoHandwrittenFile(params: {
  questionNumber: number;
  lines: string[];
}): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 460;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ tạo ảnh canvas.");
  }

  // Nền giấy kẻ ngang nhẹ
  ctx.fillStyle = "#FCFCFA";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#E5ECE8";
  ctx.lineWidth = 1;
  for (let y = 76; y < canvas.height - 24; y += 52) {
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(canvas.width - 32, y);
    ctx.stroke();
  }

  // Lề đỏ vở viết
  ctx.strokeStyle = "#F5C6C6";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(74, 0);
  ctx.lineTo(74, canvas.height);
  ctx.stroke();

  // Tiêu đề câu
  ctx.fillStyle = "#1B3B2E";
  ctx.font = "italic 700 26px Georgia, serif";
  ctx.fillText(`Bai lam tu luan - Cau ${params.questionNumber}:`, 92, 62);

  // Các dòng chữ viết tay mực xanh đậm
  ctx.fillStyle = "#1E3A5F";
  ctx.font = "italic 25px 'Comic Sans MS', 'Segoe Print', Georgia, serif";
  params.lines.forEach((line, idx) => {
    ctx.fillText(line, 92, 120 + idx * 52);
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Không thể xuất ảnh mẫu."))),
      "image/jpeg",
      0.88
    );
  });

  return new File([blob], `bai_lam_cau_${params.questionNumber}.jpg`, {
    type: "image/jpeg",
  });
}

export const essayStorageService = {
  validateImageFile(file: File): string | null {
    if (file.size === 0) {
      return "Tệp ảnh rỗng. Vui lòng chụp hoặc chọn lại ảnh khác.";
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return "Ảnh vượt quá 10 MB. Vui lòng chọn ảnh có dung lượng nhỏ hơn.";
    }
    if (file.type && !ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
      return "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.";
    }
    return null;
  },

  /**
   * Tải ảnh bài làm tự luận lên Supabase Storage (bucket `essay-submissions`).
   * Nếu bucket chưa được khởi tạo trên Supabase Dashboard, tự động chuyển sang
   * lưu ảnh nén inline kèm cảnh báo cấu hình để luồng demo không bao giờ bị chặn.
   */
  async uploadEssayImage(params: {
    file: File;
    assignmentId: string;
    studentId: string;
    questionNumber: number;
    scope?: "essay" | "viva";
    pageIndex?: number;
  }): Promise<EssayUploadResult> {
    const validationError = this.validateImageFile(params.file);
    if (validationError) {
      throw new Error(validationError);
    }

    const alreadyFallback = Boolean(cachedBucketFailureReason);
    const { blob, dataUrl, img } = await compressImageFile(
      params.file,
      alreadyFallback
    );
    const safeName =
      sanitizeFileName(params.file.name) ||
      `bai_lam_cau_${params.questionNumber}.jpg`;
    const scopePrefix = params.scope === "viva" ? "viva" : "essay";
    const pagePart =
      typeof params.pageIndex === "number" ? `_p${params.pageIndex + 1}` : "";
    const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const storagePath = `${params.assignmentId}/${params.studentId}/${scopePrefix}_q${params.questionNumber}${pagePart}_${uniqueSuffix}_${safeName}`;

    const buildInlineFallback = (reason: string): EssayUploadResult => {
      // Nếu Storage không khả dụng -> dùng bản nén gọn (<=960px, q=0.68) để lưu nhanh & không vượt giới hạn JSON/localStorage
      const compactUrl =
        !alreadyFallback && img
          ? (renderScaledJpeg(img, 960, 0.68) ?? dataUrl)
          : dataUrl;
      const compactSize =
        compactUrl === dataUrl
          ? blob.size
          : Math.round((compactUrl.length * 3) / 4);
      return {
        imageUrl: compactUrl,
        storagePath: null,
        storageProvider: "inline_fallback",
        fileName: params.file.name || safeName,
        fileSizeBytes: compactSize,
        previewBase64: compactUrl,
        bucketWarning: `Đang lưu ảnh dự phòng inline do Supabase Storage (${activeWorkingBucket}): ${reason}`,
      };
    };

    if (cachedBucketFailureReason) {
      return buildInlineFallback(cachedBucketFailureReason);
    }

    try {
      const supabase = getSupabaseClient();
      const bucketsToTry =
        activeWorkingBucket !== DEFAULT_ESSAY_BUCKET
          ? [activeWorkingBucket, DEFAULT_ESSAY_BUCKET]
          : [activeWorkingBucket];

      let lastReason = "Bucket Supabase Storage chưa được cấu hình.";

      for (const bucketName of bucketsToTry) {
        const { error: uploadError } = await supabase.storage
          .from(bucketName)
          .upload(storagePath, blob, {
            contentType: "image/jpeg",
            cacheControl: "3600",
            upsert: true,
          });

        if (!uploadError) {
          activeWorkingBucket = bucketName;
          const { data: pubData } = supabase.storage
            .from(bucketName)
            .getPublicUrl(storagePath);

          if (pubData?.publicUrl) {
            return {
              imageUrl: pubData.publicUrl,
              storagePath,
              storageProvider: "supabase",
              fileName: params.file.name || safeName,
              fileSizeBytes: blob.size,
              previewBase64: dataUrl,
            };
          }
        } else {
          lastReason = uploadError.message || lastReason;
        }
      }

      if (isPermanentStorageConfigError(lastReason)) {
        cachedBucketFailureReason = lastReason;
      }
      return buildInlineFallback(lastReason);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (isPermanentStorageConfigError(reason)) {
        cachedBucketFailureReason = reason;
      }
      return buildInlineFallback(reason);
    }
  },

  async deleteEssayImage(storagePath?: string | null): Promise<void> {
    if (!storagePath || !storagePath.trim()) return;
    try {
      const supabase = getSupabaseClient();
      await supabase.storage.from(activeWorkingBucket).remove([storagePath]);
    } catch {
      // Best-effort cleanup; ignore if bucket/policy not yet configured
    }
  },
};

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
