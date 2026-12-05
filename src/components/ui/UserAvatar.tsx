"use client";

import React, { useState } from "react";
import { getInitials } from "@/lib/utils/format";

interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_MAP = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-13 w-13 text-lg",
  xl: "h-24 w-24 text-2xl",
};

export function UserAvatar({
  name,
  avatarUrl,
  size = "md",
  className = "",
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const cleanUrl = avatarUrl?.trim();
  const showImg = Boolean(cleanUrl && !imgError);

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E2E8E4] bg-[#EDF6ED] font-extrabold text-[#1B3B2E] ${SIZE_MAP[size]} ${className}`}
    >
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cleanUrl}
          alt={name ?? "Avatar"}
          className="h-full w-full object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
