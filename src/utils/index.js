// LexiRead — Utility / Helper Functions

import React from "react";

/**
 * Split simplified text into individual sentence chunks for chunked reading mode.
 */
export function splitIntoChunks(text) {
  if (!text) return [];
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
  return sentences.map((s) => s.trim()).filter((s) => s.length > 0);
}

/**
 * Estimate how long a simplify call will take (in ms) based on past samples.
 */
const TIMES_KEY = "lexiread_simplify_times";

export function estimateMs(chars) {
  try {
    const samples = JSON.parse(localStorage.getItem(TIMES_KEY) || "[]");
    if (samples.length > 0) {
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      return Math.min(20000, Math.max(2000, Math.round(avg * chars)));
    }
  } catch {}
  return Math.min(20000, 4000 + chars * 25);
}

/**
 * Record a timing sample for future estimates.
 */
export function recordSample(chars, ms) {
  if (!chars) return;
  try {
    const samples = JSON.parse(localStorage.getItem(TIMES_KEY) || "[]");
    samples.push(ms / chars);
    localStorage.setItem(TIMES_KEY, JSON.stringify(samples.slice(-5)));
  } catch {}
}

/**
 * Format milliseconds as a human-readable seconds string (e.g. "3.2s").
 */
export function formatSeconds(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Highlight key concepts in text by wrapping them in styled <span> elements.
 */
export function highlightConcepts(text, concepts) {
  if (!concepts || concepts.length === 0 || !text) return [text];
  const escaped = concepts.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  const parts = [];
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    parts.push(
      React.createElement(
        "span",
        {
          key: match.index,
          style: {
            backgroundColor: "#FDE8E8",
            color: "#C53030",
            padding: "1px 6px",
            borderRadius: "4px",
            fontWeight: "500",
            fontSize: "inherit",
          },
        },
        match[0]
      )
    );
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : [text];
}

/**
 * Auto-configure accessibility settings based on selected reading problems.
 * Returns an object with the settings to apply.
 */
export function getAutoConfig(problems) {
  const config = {};
  if (problems.includes("losing_place")) {
    config.rulerEnabled = true;
  }
  if (problems.includes("long_words")) {
    config.useDyslexicFont = true;
    config.letterSpacing = 0.12;
  }
  if (problems.includes("too_much_text")) {
    config.chunkedMode = true;
    config.fontSize = 20;
    config.lineHeight = 2.2;
  }
  if (problems.includes("remembering")) {
    config.chunkedMode = true;
  }
  if (problems.includes("understanding")) {
    config.fontSize = 20;
  }
  return config;
}

/**
 * Split long text into chunks for bulk simplification.
 */
export function splitForBulkSimplify(text, maxChunkSize = 2500) {
  const rawChunks = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= maxChunkSize) {
      rawChunks.push(remaining);
      break;
    }
    let splitAt = remaining.lastIndexOf("\n\n", maxChunkSize);
    if (splitAt < maxChunkSize * 0.4) {
      splitAt = remaining.lastIndexOf(". ", maxChunkSize);
      if (splitAt < maxChunkSize * 0.4) {
        splitAt = remaining.lastIndexOf("\n", maxChunkSize);
        if (splitAt < maxChunkSize * 0.4) {
          splitAt = maxChunkSize;
        }
      }
      if (splitAt > 0 && remaining[splitAt] === ".") splitAt += 1;
    }
    rawChunks.push(remaining.substring(0, splitAt).trim());
    remaining = remaining.substring(splitAt).trim();
  }
  return rawChunks;
}

/**
 * Strip Markdown formatting from raw text.
 */
export function stripMarkdown(rawText) {
  return rawText
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/`{1,3}[^`]*`{1,3}/g, (m) => m.replace(/`/g, ""))
    .replace(/```[\s\S]*?```/g, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
    .replace(/^\s*---+\s*$/gm, "")
    .replace(/\|.*\|/g, "")
    .replace(/^\s*[-:]+\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
