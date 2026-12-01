import { describe, expect, it } from "vitest";
import { estimateGenerationUsd, formatUsd } from "./ai-costs";

describe("estimateGenerationUsd", () => {
  it("montages locaux : seul le texte est payant", () => {
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "montage", openAiConfigured: true })).toBeCloseTo(0.001);
  });
  it("mises en scène IA : texte + 0,05 $ par photo", () => {
    expect(estimateGenerationUsd({ extraCount: 0, extraKind: "ai", openAiConfigured: true })).toBeCloseTo(0.001);
    expect(estimateGenerationUsd({ extraCount: 1, extraKind: "ai", openAiConfigured: true })).toBeCloseTo(0.051);
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "ai", openAiConfigured: true })).toBeCloseTo(0.101);
  });
  it("photos de référence en plus : lues par le texte et envoyées avec chaque mise en scène", () => {
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "montage", openAiConfigured: true, photoCount: 1 })).toBeCloseTo(0.001);
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "montage", openAiConfigured: true, photoCount: 3 })).toBeCloseTo(0.0014);
    // 2 mises en scène × (0,05 + 3 références × 0,01) + texte (0,001 + 3 × 0,0002)
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "ai", openAiConfigured: true, photoCount: 4 })).toBeCloseTo(0.1616);
    // Au-delà du maximum : plafonné.
    expect(estimateGenerationUsd({ extraCount: 0, extraKind: "ai", openAiConfigured: true, photoCount: 9 })).toBeCloseTo(0.0016);
  });
  it("sans OpenAI : gratuit (photos locales uniquement)", () => {
    expect(estimateGenerationUsd({ extraCount: 2, extraKind: "ai", openAiConfigured: false })).toBe(0);
  });
});

describe("formatUsd", () => {
  it("affichage lisible", () => {
    expect(formatUsd(0)).toBe("gratuit");
    expect(formatUsd(0.001)).toBe("≈ 0,001 $");
    expect(formatUsd(0.101)).toBe("≈ 0,10 $");
  });
});
