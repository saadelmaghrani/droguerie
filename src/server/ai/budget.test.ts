// Plafond du site : dépense prévue (prudente) d'une génération, recherche web comprise quand elle est active.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { ESTIMATED_COST_USD, plannedCostUsd } from "./budget";

describe("dépense prévue", () => {
  it("texte seul ; + recherche web si active ; + photos IA et références", () => {
    expect(plannedCostUsd(0, 0)).toBeCloseTo(ESTIMATED_COST_USD.text);
    expect(plannedCostUsd(0, 0, true)).toBeCloseTo(ESTIMATED_COST_USD.text + ESTIMATED_COST_USD.webSearch);
    expect(plannedCostUsd(1, 2, true)).toBeCloseTo(0.005 + 0.03 + 2 * 0.001 + 0.06 + 2 * 0.015);
  });
});
