"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import {
  type ClassModel,
  type CourseModel,
  getClassCodeLabel,
  getCourseCodeLabel,
} from "@/lib/models/domain";

export interface ClassFormValues {
  name: string;
  semester: string;
  room: string;
  courseId: string | null;
  status: string;
}

interface ClassFormModalProps {
  open: boolean;
  existing?: ClassModel | null;
  courses: CourseModel[];
  onClose: () => void;
  onSubmit: (values: ClassFormValues) => Promise<void>;
}

export function ClassFormModal({
  open,
  existing,
  courses,
  onClose,
  onSubmit,
}: ClassFormModalProps) {
  const [name, setName] = useState("");
  const [semester, setSemester] = useState("");
  const [room, setRoom] = useState("");
  const [courseId, setCourseId] = useState("");
  const [status, setStatus] = useState("active");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(existing?.name ?? "");
    setSemester(existing?.semester ?? "");
    setRoom(existing?.room ?? "");
    const validIds = new Set(courses.map((c) => c.id));
    setCourseId(
      existing?.courseId && validIds.has(existing.courseId)
        ? existing.courseId
        : courses[0]?.id ?? ""
    );
    setStatus(existing?.status ?? "active");
  }, [open, existing, courses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !semester.trim() || !courseId) return;
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        semester: semester.trim(),
        room: room.trim(),
        courseId: courseId || null,
        status,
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
      title={existing ? "Cập nhật lớp học" : "Tạo lớp học mới"}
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
            form="class-form-modal"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1B3B2E] px-5 py-2 text-sm font-bold text-white hover:bg-[#142D23] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {existing ? "Lưu" : "Tạo lớp"}
          </button>
        </>
      }
    >
      <form
        id="class-form-modal"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        {existing ? (
          <div className="inline-block rounded-full bg-[#EDF6ED] px-3 py-1 text-xs font-bold text-[#1B3B2E]">
            Mã lớp tự động: {getClassCodeLabel(existing)}
          </div>
        ) : (
          <p className="text-xs text-[#6B7280]">
            Mã lớp học sẽ được hệ thống tự động tạo.
          </p>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Tên lớp học *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Giải tích 1 - Nhóm 01"
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Môn học (Học phần) *
          </label>
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            required
            className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          >
            <option value="" disabled>
              Chọn học phần
            </option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {getCourseCodeLabel(c)} - {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Học kỳ *
          </label>
          <input
            type="text"
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            placeholder="VD: 2026.1"
            required
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#111827]">
            Phòng học
          </label>
          <input
            type="text"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder="VD: D3-204"
            className="w-full rounded-xl border border-[#CFD8D3] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
          />
        </div>

        {existing && (
          <div>
            <label className="mb-1 block text-xs font-bold text-[#111827]">
              Trạng thái
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-xl border border-[#CFD8D3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1B3B2E]"
            >
              <option value="active">Đang hoạt động</option>
              <option value="completed">Đã kết thúc</option>
              <option value="archived">Lưu trữ</option>
            </select>
          </div>
        )}
      </form>
    </Modal>
  );
}
