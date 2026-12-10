// Photos retenues par défaut après « Générer avec l'IA » : « Aucune » photo IA → photo d'origine telle quelle en
// photo principale ; avec photos IA → photos IA d'abord (comportement inchangé).
import { describe, expect, it, vi } from "vitest";

// Le composant importe des actions serveur : aucune base ici.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { defaultDraftSelection } from "./draft-photos";
import type { ProductDraft } from "./new-product-ai";

const image = (key: string) => ({ key, width: 800, height: 800 });
const draft = (over: Partial<ProductDraft>): ProductDraft => ({
  ok: true,
  draftId: "d",
  original: image("products/d/origine"),
  studio: null,
  extras: [],
  text: { ok: true, value: { name: "Éponge", description: "", category: null } },
  ...over,
});

describe("photos retenues par défaut", () => {
  it("« Aucune » (pas de fond blanc) : la photo d'origine, telle quelle, est la photo principale", () => {
    expect(defaultDraftSelection(draft({})).order).toEqual(["original"]);
  });

  it("avec photos IA : photos IA retenues (fond blanc et origine restent proposés)", () => {
    const d = draft({
      studio: { ok: true, value: image("products/d/blanc") },
      extras: [{ slot: "ai-0", label: "Fond blanc", part: { ok: true, value: image("products/d/ia") } }],
    });
    expect(defaultDraftSelection(d).order).toEqual(["ai-0"]);
  });

  it("fond blanc préparé mais photo IA en échec : fond blanc en photo principale (inchangé)", () => {
    const d = draft({
      studio: { ok: true, value: image("products/d/blanc") },
      extras: [{ slot: "ai-0", label: "Fond blanc", part: { ok: false, message: "échec", accountAction: false } }],
    });
    expect(defaultDraftSelection(d).order).toEqual(["studio"]);
  });
});
