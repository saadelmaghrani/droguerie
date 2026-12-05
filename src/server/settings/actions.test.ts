// Paramètres : le logo / l'image de bannière ne sont appliqués qu'avec « Enregistrer » (saveStoreSettings),
// en même temps que les autres champs ; une erreur → rien n'est enregistré, aucun fichier orphelin.
// Base simulée en mémoire ; stockage dans un dossier temporaire (jamais storage/).
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "settings-test-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});

type Row = Record<string, unknown> & { logoKey: string | null; heroImageKey: string | null };
const db = vi.hoisted(() => ({ row: null as Row | null, failUpdate: false, writes: 0 }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    storeSettings: {
      findUnique: async () => (db.row ? { ...db.row } : null),
      upsert: async ({ update }: { update: Record<string, unknown> }) => {
        if (db.failUpdate) throw new Error("base indisponible");
        db.writes++;
        db.row = { ...(db.row as Row), ...update };
      },
    },
  },
}));
vi.mock("@/server/auth/dal", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/server/catalogue/cache", () => ({ invalidateCatalogue: () => {} }));

import { saveStoreSettings } from "./actions";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

const logoFiles = () => {
  try {
    return readdirSync(path.join(UPLOADS, "settings", "logo")).sort();
  } catch {
    return [];
  }
};
const png = async (width = 300, height = 100) =>
  new File([new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#c00" } }).png().toBuffer())], "logo.png", { type: "image/png" });
function form(fields: Record<string, string | File> = {}) {
  const data = new FormData();
  const base = { storeName: "Droguerie Test", primaryColor: "#334155", metaPixels: "[]", homeSectionsOrder: "categories,featured,newArrivals" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) data.set(k, v);
  return data;
}

beforeEach(() => {
  db.row = { storeName: "Ancien nom", logoKey: null, heroImageKey: null };
  db.failUpdate = false;
  db.writes = 0;
});

describe("logo appliqué seulement au clic sur « Enregistrer »", () => {
  it("Enregistrer avec un logo choisi : logo + champs appliqués en une seule écriture", async () => {
    const result = await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: await png() }));
    expect(result).toMatchObject({ ok: true });
    expect(db.writes).toBe(1);
    expect(db.row?.storeName).toBe("Droguerie Test");
    expect(db.row?.logoKey).toMatch(/^settings\/logo\/[0-9a-f]{32}$/);
    expect(existsSync(path.join(UPLOADS, `${db.row!.logoKey}-512.webp`))).toBe(true);
  });

  it("sans brouillon (Annuler / rien choisi) : logo enregistré inchangé", async () => {
    db.row!.logoKey = "settings/logo/ancien";
    expect(await saveStoreSettings(undefined, form())).toMatchObject({ ok: true });
    expect(db.row?.logoKey).toBe("settings/logo/ancien");
  });

  it("champ invalide : RIEN n'est enregistré, le logo choisi n'est même pas traité", async () => {
    const before = logoFiles();
    const result = await saveStoreSettings(undefined, form({ storeName: "X", logoAction: "replace", logoFile: await png() }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { storeName: expect.any(String) } });
    expect(db.writes).toBe(0);
    expect(db.row?.logoKey).toBeNull();
    expect(logoFiles()).toEqual(before);
  });

  it("logo refusé : erreur sous le logo, aucun champ enregistré", async () => {
    const result = await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: new File([new Uint8Array([1, 2, 3])], "x.png", { type: "image/png" }) }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { logo: expect.stringMatching(/^Logo : .*lisible/) } });
    expect(db.writes).toBe(0);
    expect(db.row?.storeName).toBe("Ancien nom");
  });

  it("remplacement : ancien logo supprimé du disque après l'écriture en base", async () => {
    await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: await png() }));
    const first = db.row!.logoKey!;
    await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: await png(400, 120) }));
    expect(db.row?.logoKey).not.toBe(first);
    expect(existsSync(path.join(UPLOADS, `${first}-512.webp`))).toBe(false);
  });

  it("retrait : appliqué à l'enregistrement (base + fichiers)", async () => {
    await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: await png() }));
    const key = db.row!.logoKey!;
    expect(await saveStoreSettings(undefined, form({ logoAction: "remove" }))).toMatchObject({ ok: true });
    expect(db.row?.logoKey).toBeNull();
    expect(existsSync(path.join(UPLOADS, `${key}-512.webp`))).toBe(false);
  });

  it("échec de la base : message, nouveau logo supprimé (aucun fichier orphelin)", async () => {
    const before = logoFiles();
    db.failUpdate = true;
    const result = await saveStoreSettings(undefined, form({ logoAction: "replace", logoFile: await png() }));
    expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/Enregistrement impossible/) });
    expect(logoFiles()).toEqual(before);
  });

  it("image de bannière : même règle", async () => {
    const hero = await png(1600, 600);
    expect(await saveStoreSettings(undefined, form({ heroAction: "replace", heroFile: hero }))).toMatchObject({ ok: true });
    expect(db.row?.heroImageKey).toMatch(/^settings\/hero\//);
    expect(db.row?.logoKey).toBeNull();
  });
});
