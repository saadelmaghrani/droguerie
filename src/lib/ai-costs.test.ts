import { describe, expect, it } from "vitest";
import { aiUploadSizeError, estimateGenerationUsd, formatUsd } from "./ai-costs";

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

describe("taille des photos envoyées à l'IA", () => {
  const MB = 1024 * 1024;
  it("photo principale de 8 Mo + 3 références réduites : accepté", () => {
    expect(aiUploadSizeError([8 * MB, 0.5 * MB, 0.6 * MB, 0.4 * MB])).toBeNull();
  });
  it("référence non réduite (ex. HEIC) : message nommant la photo", () => {
    expect(aiUploadSizeError([2 * MB, 0.5 * MB, 6 * MB])).toMatch(/^Photo 3 trop lourde \(6\.0 Mo\)/);
  });
  it("total au-delà de la limite : message clair", () => {
    expect(aiUploadSizeError([8 * MB, 3.5 * MB])).toMatch(/trop lourdes au total \(11\.5 Mo, 11 Mo au maximum\)/);
  });
  it("la photo principale seule n'est jamais refusée ici (8 Mo, vérifiée à l'ajout)", () => {
    expect(aiUploadSizeError([8 * MB])).toBeNull();
  });
});

describe("formatUsd", () => {
  it("affichage lisible", () => {
    expect(formatUsd(0)).toBe("gratuit");
    expect(formatUsd(0.001)).toBe("≈ 0,001 $");
    expect(formatUsd(0.101)).toBe("≈ 0,10 $");
  });
});
