import { describe, expect, it } from "vitest";
import { createRateWindow } from "./rate-window";

describe("limite de demandes par fenêtre", () => {
  it("5 demandes acceptées, la 6e refusée, de nouveau acceptée après 10 minutes ; par adresse", () => {
    const limited = createRateWindow({ max: 5, windowMs: 10 * 60_000 });
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(limited("1.2.3.4", t + i)).toBe(false);
    expect(limited("1.2.3.4", t + 10)).toBe(true);
    expect(limited("5.6.7.8", t + 10)).toBe(false); // autre visiteur non concerné
    expect(limited("1.2.3.4", t + 10 * 60_000 + 5)).toBe(false);
  });
});
