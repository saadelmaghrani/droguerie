import { describe, expect, it } from "vitest";
import { aiUploadSizeError, DEFAULT_SCENE_BACKGROUND, estimateGenerationUsd, formatUsd, parseDraftOptions } from "./ai-costs";

describe("estimateGenerationUsd", () => {
  it("sans photo IA : seul le texte est payant (montages gratuits : section Photos)", () => {
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true })).toBeCloseTo(0.001);
  });
  it("photos IA : texte + 0,05 $ par photo", () => {
    expect(estimateGenerationUsd({ extraCount: 1, openAiConfigured: true })).toBeCloseTo(0.051);
    expect(estimateGenerationUsd({ extraCount: 2, openAiConfigured: true })).toBeCloseTo(0.101);
  });
  it("photos de référence en plus : lues par le texte et envoyées avec chaque mise en scène", () => {
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true, photoCount: 1 })).toBeCloseTo(0.001);
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true, photoCount: 3 })).toBeCloseTo(0.0014);
    // 2 mises en scène × (0,05 + 3 références × 0,01) + texte (0,001 + 3 × 0,0002)
    expect(estimateGenerationUsd({ extraCount: 2, openAiConfigured: true, photoCount: 4 })).toBeCloseTo(0.1616);
    // Au-delà du maximum : plafonné.
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true, photoCount: 9 })).toBeCloseTo(0.0016);
  });
  it("sans OpenAI : gratuit (photos locales uniquement)", () => {
    expect(estimateGenerationUsd({ extraCount: 2, openAiConfigured: false })).toBe(0);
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

describe("options de génération reçues", () => {
  it("fond des photos IA : toujours blanc pur", () => {
    expect(DEFAULT_SCENE_BACKGROUND).toBe("white");
    expect(parseDraftOptions("2")).toEqual({ extraCount: 2, sceneBackground: "white" });
    expect(parseDraftOptions("1")?.sceneBackground).toBe("white");
  });
  it("aucune photo IA si rien n'est demandé ; nombre invalide refusé", () => {
    expect(parseDraftOptions(null)).toEqual({ extraCount: 0, sceneBackground: "white" });
    expect(parseDraftOptions("")).toEqual({ extraCount: 0, sceneBackground: "white" });
    expect(parseDraftOptions("3")).toBeNull();
    expect(parseDraftOptions("scene")).toBeNull();
    expect(parseDraftOptions("-1")).toBeNull();
  });
});

describe("coût de la vérification web", () => {
  it("ajoutée au texte seulement si active (≈ 0,01 $)", () => {
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true, webSearch: true })).toBeCloseTo(0.011);
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: true, webSearch: false })).toBeCloseTo(0.001);
    expect(estimateGenerationUsd({ extraCount: 0, openAiConfigured: false, webSearch: true })).toBe(0);
  });
});

