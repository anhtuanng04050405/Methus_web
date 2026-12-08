"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { type CourseModel, getCourseCodeLabel } from "@/lib/models/domain";

export interface CourseFormValues {
  name: string;
  credits: number;
  description: string;
}

interface CourseFormModalProps {
  open: boolean;
  existing?: CourseModel | null;
  onClose: () => void;
  onSubmit: (values: CourseFormValues) => Promise<void>;
}

export function CourseFormModal({
  open,
  existing,
  onClose,
  onSubmit,
}: CourseFormModalProps) {
  const [name, setName] = useState("");
  const [credits, setCredits] = useState("3");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? "");
    setCredits(existing ? String(existing.credits) : "3");
    setDescription(existing?.description ?? "");
  }, [open, existing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCredits = Number.parseInt(credits, 10);
    if (!name.trim() || Number.isNaN(parsedCredits) || parsedCredits <= 0) {
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        credits: parsedCredits,
        description: description.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existing ? "Sửa môn học" : "Thêm môn học"}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-[#50635D] hover:bg-[#F3F6F4]"
          >
            Huỷ
          </button>
          <button
            type="submit"
            form="course-form-modal"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {existing ? "Lưu" : "Thêm"}
          </button>
        </>
      }
    >
      <form
        id="course-form-modal"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        {existing ? (
          <div className="inline-block rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#1B3B2E]">
            Mã môn tự động: {getCourseCodeLabel(existing)}
          </div>
        ) : (
          <p className="text-xs text-[#6B7280]">
            Mã môn sẽ được hệ thống tự động tạo.
          </p>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Tên môn học *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Giải tích 1"
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Số tín chỉ *
          </label>
          <input
            type="number"
            min={1}
            max={20}
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Mô tả
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn gọn nội dung học phần"
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>
      </form>
    </Modal>
  );
}
