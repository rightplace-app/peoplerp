import { describe, it, expect } from "vitest";
import { assignColor, vocabIndex, chipStyle, VOCAB_PALETTE, type VocabItem } from "../vocab.js";

describe("assignColor", () => {
  it("returns the first palette color for an empty list", () => {
    expect(assignColor([])).toBe(VOCAB_PALETTE[0]);
  });

  it("returns the first unused palette color", () => {
    const used: VocabItem[] = [
      { name: "a", color: VOCAB_PALETTE[0] },
      { name: "b", color: VOCAB_PALETTE[1] },
    ];
    expect(assignColor(used)).toBe(VOCAB_PALETTE[2]);
  });

  it("cycles by count when all palette colors are used", () => {
    const used: VocabItem[] = VOCAB_PALETTE.map((color, i) => ({ name: `n${i}`, color }));
    expect(assignColor(used)).toBe(VOCAB_PALETTE[used.length % VOCAB_PALETTE.length]);
  });
});

describe("vocabIndex", () => {
  it("maps lowercased names to items", () => {
    const items: VocabItem[] = [{ name: "VIP", color: "#111111" }];
    const idx = vocabIndex(items);
    expect(idx.get("vip")?.color).toBe("#111111");
    expect(idx.has("VIP")).toBe(false); // keys are lowercased
  });
});

describe("chipStyle", () => {
  it("returns neutral style when no color", () => {
    const s = chipStyle(undefined);
    expect(s.backgroundColor).toBeDefined();
    expect(s.color).toBeUndefined(); // inherits foreground
  });

  it("derives tinted style from a hex color", () => {
    const s = chipStyle("#3366ff");
    expect(s.color).toBe("#3366ff");
    expect(String(s.backgroundColor)).toContain("#3366ff");
  });
});
