// Predefined, colored roles/tags vocabulary for the People applet.
// Stored app-global in `ctx.sdk.appletState` under the "vocab" key
// (see peopleStore.ts). "Predefined-only + neutral": only items the user
// explicitly adds live here; values on a person that aren't in the list
// render as neutral chips and never auto-join the vocabulary.

import type { CSSProperties } from "react";

export interface VocabItem {
  /** Display name; user casing preserved. Matching is case-insensitive. */
  name: string;
  /** Hex color, e.g. "#0ea5e9". */
  color: string;
}

export interface Vocab {
  roles: VocabItem[];
  tags: VocabItem[];
}

export const EMPTY_VOCAB: Vocab = { roles: [], tags: [] };

/**
 * Color grid for the picker — one column per hue, shades top→bottom (darkest
 * first, lightening toward white). Rendered as a grid so the picker reads as
 * "darker on top, lighter at the bottom".
 */
export const VOCAB_PALETTE_GRID: string[][] = [
  ["#475569", "#64748b", "#94a3b8", "#cbd5e1"], // slate
  ["#dc2626", "#ef4444", "#f87171", "#fca5a5"], // red
  ["#ea580c", "#f97316", "#fb923c", "#fdba74"], // orange
  ["#d97706", "#f59e0b", "#fbbf24", "#fcd34d"], // amber
  ["#16a34a", "#22c55e", "#4ade80", "#86efac"], // green
  ["#0d9488", "#14b8a6", "#2dd4bf", "#5eead4"], // teal
  ["#0284c7", "#0ea5e9", "#38bdf8", "#7dd3fc"], // sky
  ["#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"], // blue
  ["#7c3aed", "#8b5cf6", "#a78bfa", "#c4b5fd"], // violet
  ["#db2777", "#ec4899", "#f472b6", "#f9a8d4"], // pink
];

/**
 * Flat palette used for auto-assigning a color on create — the mid shade of
 * each hue, so successive new items rotate across distinct hues.
 */
export const VOCAB_PALETTE: string[] = VOCAB_PALETTE_GRID.map((col) => col[1]);

/** First palette color not already used by `items`; cycles by count if all used. */
export function assignColor(items: VocabItem[]): string {
  const used = new Set(items.map((i) => i.color.toLowerCase()));
  const free = VOCAB_PALETTE.find((c) => !used.has(c.toLowerCase()));
  return free ?? VOCAB_PALETTE[items.length % VOCAB_PALETTE.length];
}

/** name(lowercased, trimmed) → VocabItem, for O(1) color lookup while rendering. */
export function vocabIndex(items: VocabItem[]): Map<string, VocabItem> {
  const m = new Map<string, VocabItem>();
  for (const it of items) m.set(it.name.trim().toLowerCase(), it);
  return m;
}

/** Subtle chip styling from a hex; neutral fallback when color is undefined. */
export function chipStyle(color?: string): CSSProperties {
  if (!color) {
    // Neutral: matches the applet's existing gray tag chips.
    return { backgroundColor: "rgb(var(--foreground) / 0.10)" };
  }
  return {
    backgroundColor: `${color}1f`, // ~12% alpha tint
    color,
    boxShadow: `inset 0 0 0 1px ${color}40`,
  };
}
