"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  dismissible?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-lg",
  dismissible = true,
  children,
  footer,
}: ModalProps) {
  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dismissible, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-[#10201D]/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (dismissible && onClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[#E2E8E4] bg-white shadow-2xl ${maxWidthClass}`}
      >
        {(title || (dismissible && onClose)) && (
          <div className="flex items-start justify-between gap-3 border-b border-[#E2E8E4] px-5 py-4">
            <div className="min-w-0">
              {title && (
                <h2 className="text-[17px] font-extrabold text-[#111827]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-xs text-[#6B7280]">{subtitle}</p>
              )}
            </div>
            {dismissible && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F6F4] hover:text-[#111827]"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8E4] bg-[#F9FAF9] px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
