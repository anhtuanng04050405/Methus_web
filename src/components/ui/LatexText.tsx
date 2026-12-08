"use client";

import React, { useMemo } from "react";
import katex from "katex";

interface LatexSegment {
  content: string;
  isMath: boolean;
  isDisplay: boolean;
  raw: string;
}

const LATEX_PATTERN =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+(?<!\\)\$)/g;

export function parseLatexSegments(input: string): LatexSegment[] {
  if (!input) return [];
  const segments: LatexSegment[] = [];
  let cursor = 0;

  LATEX_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LATEX_PATTERN.exec(input)) !== null) {
    if (match.index > cursor) {
      segments.push({
        content: input.slice(cursor, match.index),
        isMath: false,
        isDisplay: false,
        raw: "",
      });
    }

    const raw = match[0];
    let body = raw;
    let isDisplay = false;

    if (raw.startsWith("$$") && raw.endsWith("$$") && raw.length >= 4) {
      body = raw.slice(2, -2).trim();
      isDisplay = true;
    } else if (raw.startsWith("\\[") && raw.endsWith("\\]") && raw.length >= 4) {
      body = raw.slice(2, -2).trim();
      isDisplay = true;
    } else if (raw.startsWith("\\(") && raw.endsWith("\\)") && raw.length >= 4) {
      body = raw.slice(2, -2).trim();
    } else if (raw.startsWith("$") && raw.endsWith("$") && raw.length >= 2) {
      body = raw.slice(1, -1).trim();
    }

    if (!body) {
      segments.push({ content: raw, isMath: false, isDisplay: false, raw });
    } else {
      segments.push({ content: body, isMath: true, isDisplay, raw });
    }
    cursor = match.index + raw.length;
  }

  if (cursor < input.length) {
    segments.push({
      content: input.slice(cursor),
      isMath: false,
      isDisplay: false,
      raw: "",
    });
  }

  return segments;
}

interface LatexTextProps {
  text: string;
  className?: string;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
}

/**
 * Hiển thị văn bản có chứa công thức toán học LaTeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)
 * sử dụng KaTeX, tương đương widget `LatexText` của `demo_app`.
 */
export function LatexText({
  text,
  className = "",
  prefix,
  suffix,
}: LatexTextProps) {
  const segments = useMemo(() => parseLatexSegments(text), [text]);

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {prefix}
      {segments.map((seg, idx) => {
        if (!seg.isMath) {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(seg.content, {
            displayMode: seg.isDisplay,
            throwOnError: false,
            strict: false,
          });
          return (
            <span
              key={idx}
              className={
                seg.isDisplay
                  ? "my-1.5 block overflow-x-auto"
                  : "mx-0.5 inline-block align-middle"
              }
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return (
            <React.Fragment key={idx}>
              {seg.raw || seg.content}
            </React.Fragment>
          );
        }
      })}
      {suffix}
    </span>
  );
}
