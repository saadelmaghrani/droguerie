// Paramètres : le logo / les images de la bannière ne sont appliqués qu'avec « Enregistrer » (saveStoreSettings),
// en même temps que les autres champs, en UNE transaction ; une erreur → rien n'est enregistré, aucun fichier
// orphelin, les fichiers existants ne sont supprimés qu'après validation.
// Base simulée en mémoire, avec une VRAIE annulation de transaction (instantané restauré en cas d'erreur) ;
// stockage dans un dossier temporaire (jamais storage/).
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

const db = vi.hoisted(() => ({
  row: null as (Record<string, unknown> & { logoKey: string | null; faviconKey?: string | null; heroImageKeys: string[] }) | null,
  failUpdate: false,
  failCommit: false,
  /** Simule un autre onglet qui modifie la bannière entre la lecture et la transaction. */
  concurrentHero: null as string[] | null,
  writes: 0,
}));
vi.mock("@/lib/prisma", () => {
  const storeSettings = {
    findUnique: async () => (db.row ? { ...db.row, heroImageKeys: [...db.row.heroImageKeys] } : null),
    upsert: async ({ update }: { update: Record<string, unknown> }) => {
      if (db.failUpdate) throw new Error("base indisponible");
      db.writes++;
      db.row = { ...db.row!, ...update } as typeof db.row;
    },
  };
  return {
    prisma: {
      storeSettings,
      $transaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const snapshot = structuredClone(db.row);
        if (db.concurrentHero) db.row = { ...db.row!, heroImageKeys: db.concurrentHero };
        const tx = {
          storeSettings,
          $queryRaw: async () => (db.row ? [{ logo_key: db.row.logoKey, favicon_key: db.row.faviconKey ?? null, hero_image_keys: [...db.row.heroImageKeys] }] : []),
        };
        try {
          const result = await fn(tx);
          if (db.failCommit) throw new Error("échec de la validation (COMMIT)");
          return result;
        } catch (error) {
          db.row = db.concurrentHero ? { ...snapshot!, heroImageKeys: db.concurrentHero } : snapshot; // ROLLBACK
          throw error;
        }
      },
    },
  };
});
vi.mock("@/server/auth/dal", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/server/catalogue/cache", () => ({ invalidateCatalogue: () => {} }));

import { saveStoreSettings } from "./actions";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

const filesIn = (folder: string) => {
  try {
    return readdirSync(path.join(UPLOADS, "settings", folder)).sort();
  } catch {
    return [];
  }
};
const logoFiles = () => filesIn("logo");
const heroExists = (key: string) => [800, 1600, 2400].every((w) => existsSync(path.join(UPLOADS, `${key}-${w}.webp`)));
const heroGone = (key: string) => [800, 1600, 2400].every((w) => !existsSync(path.join(UPLOADS, `${key}-${w}.webp`)));
const png = async (width = 300, height = 100) =>
  new File([new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#c00" } }).png().toBuffer())], "logo.png", { type: "image/png" });
function form(fields: Record<string, string | File> = {}) {
  const data = new FormData();
  const base = { storeName: "Droguerie Test", primaryColor: "#334155", metaPixels: "[]", homeSectionsOrder: "categories,featured,newArrivals" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) data.set(k, v);
  return data;
}

beforeEach(() => {
  db.row = { storeName: "Ancien nom", logoKey: null, faviconKey: null, heroImageKeys: [] };
  db.failUpdate = false;
  db.failCommit = false;
  db.concurrentHero = null;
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

});

describe("favicon appliqué seulement au clic sur « Enregistrer »", () => {
  const icon = (key: string, size: number) => path.join(UPLOADS, `${key}-${size}.png`);

  it("favicon choisi : 3 PNG carrés créés, clé enregistrée avec les autres champs (une écriture)", async () => {
    const result = await saveStoreSettings(undefined, form({ faviconAction: "replace", faviconFile: await png(512, 512) }));
    expect(result).toMatchObject({ ok: true });
    expect(db.writes).toBe(1);
    expect(db.row?.faviconKey).toMatch(/^settings\/favicon\/[0-9a-f]{32}$/);
    for (const size of [32, 180, 512]) expect(existsSync(icon(db.row!.faviconKey!, size))).toBe(true);
    expect(db.row?.logoKey).toBeNull(); // le logo n'est pas touché
  });

  it("remplacement : nouvelle clé (nouvelle adresse → pas d'ancienne icône en cache), anciens fichiers supprimés", async () => {
    await saveStoreSettings(undefined, form({ faviconAction: "replace", faviconFile: await png(512, 512) }));
    const first = db.row!.faviconKey!;
    await saveStoreSettings(undefined, form({ faviconAction: "replace", faviconFile: await png(256, 256) }));
    expect(db.row?.faviconKey).not.toBe(first);
    expect(existsSync(icon(first, 32))).toBe(false);
  });

  it("retrait : clé vidée (icône par défaut), fichiers supprimés", async () => {
    await saveStoreSettings(undefined, form({ faviconAction: "replace", faviconFile: await png(512, 512) }));
    const key = db.row!.faviconKey!;
    expect(await saveStoreSettings(undefined, form({ faviconAction: "remove" }))).toMatchObject({ ok: true });
    expect(db.row?.faviconKey).toBeNull();
    expect([32, 180, 512].some((size) => existsSync(icon(key, size)))).toBe(false);
  });

  it("sans brouillon : favicon inchangé ; fichier refusé : erreur sous le favicon, rien d'enregistré", async () => {
    db.row!.faviconKey = "settings/favicon/ancien";
    expect(await saveStoreSettings(undefined, form())).toMatchObject({ ok: true });
    expect(db.row?.faviconKey).toBe("settings/favicon/ancien");
    db.writes = 0;
    const bad = await saveStoreSettings(undefined, form({ storeName: "Nouveau", faviconAction: "replace", faviconFile: new File([new Uint8Array([1, 2, 3])], "f.ico", { type: "image/x-icon" }) }));
    expect(bad).toMatchObject({ ok: false, fieldErrors: { favicon: expect.stringMatching(/^Favicon : /) } });
    expect(db.writes).toBe(0);
    expect(db.row?.storeName).toBe("Droguerie Test"); // nom du 1er enregistrement, pas « Nouveau »
  });

  it("échec de la base : nouveau favicon supprimé (aucun fichier orphelin)", async () => {
    const before = filesIn("favicon");
    db.failUpdate = true;
    await saveStoreSettings(undefined, form({ faviconAction: "replace", faviconFile: await png(512, 512) }));
    expect(filesIn("favicon")).toEqual(before);
  });
});

// Bannière : liste finale envoyée comme le fait le navigateur (appendHeroDraft).
const heroForm = (items: ({ saved: string } | File)[], fields: Record<string, string | File> = {}) => {
  const data = form(fields);
  let n = 0;
  const plan = items.map((item) => {
    if (!(item instanceof File)) return item;
    data.set(`heroFile${n}`, item);
    return { file: `heroFile${n++}` };
  });
  data.set("heroImages", JSON.stringify(plan));
  return data;
};
const wide = () => png(1600, 600);
/** Bannière enregistrée de 2 images (via l'action, fichiers réels). */
async function twoSaved(): Promise<string[]> {
  expect(await saveStoreSettings(undefined, heroForm([await wide(), await wide()]))).toMatchObject({ ok: true });
  return [...db.row!.heroImageKeys];
}

describe("bannière : jusqu'à 3 images ordonnées, en une transaction", () => {
  it("ajout de 3 images : enregistrées dans l'ordre, fichiers créés", async () => {
    expect(await saveStoreSettings(undefined, heroForm([await wide(), await wide(), await wide()]))).toMatchObject({ ok: true });
    expect(db.row?.heroImageKeys).toHaveLength(3);
    for (const key of db.row!.heroImageKeys) expect(heroExists(key)).toBe(true);
  });

  it("4 images : refusé AVANT tout traitement, rien en base, aucun fichier créé", async () => {
    const before = filesIn("hero");
    const result = await saveStoreSettings(undefined, heroForm([await wide(), await wide(), await wide(), await wide()]));
    expect(result).toMatchObject({ ok: false, fieldErrors: { hero: "Bannière : 3 images au maximum." } });
    expect(db.writes).toBe(0);
    expect(filesIn("hero")).toEqual(before);
  });

  it("réordonner + retirer + ajouter : nouvel ordre ; fichier retiré supprimé APRÈS validation", async () => {
    const [a, b] = await twoSaved();
    const result = await saveStoreSettings(undefined, heroForm([{ saved: b! }, await wide()]));
    expect(result).toMatchObject({ ok: true });
    expect(db.row?.heroImageKeys[0]).toBe(b);
    expect(db.row?.heroImageKeys).toHaveLength(2);
    expect(db.row?.heroImageKeys).not.toContain(a);
    expect(heroGone(a!)).toBe(true);
    expect(heroExists(b!)).toBe(true);
  });

  it("échec PENDANT la transaction : rollback complet (champs + images), nouveaux fichiers supprimés, anciens intacts", async () => {
    const [a, b] = await twoSaved();
    const before = filesIn("hero");
    db.failUpdate = true;
    const result = await saveStoreSettings(undefined, heroForm([await wide()], { storeName: "Nouveau nom" }));
    expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/Enregistrement impossible/) });
    expect(db.row?.heroImageKeys).toEqual([a, b]);
    expect(db.row?.storeName).toBe("Droguerie Test");
    expect(filesIn("hero")).toEqual(before);
    expect(heroExists(a!) && heroExists(b!)).toBe(true);
  });

  it("échec à la VALIDATION (COMMIT) : rollback, aucun ancien fichier supprimé, aucun nouveau conservé", async () => {
    const [a, b] = await twoSaved();
    const before = filesIn("hero");
    db.failCommit = true;
    const result = await saveStoreSettings(undefined, heroForm([await wide()]));
    expect(result).toMatchObject({ ok: false });
    expect(db.row?.heroImageKeys).toEqual([a, b]);
    expect(filesIn("hero")).toEqual(before);
  });

  it("bannière modifiée entre-temps (autre onglet) : transaction annulée, message clair, rien de supprimé", async () => {
    const [a, b] = await twoSaved();
    db.concurrentHero = [b!]; // l'autre onglet a retiré « a » juste avant notre transaction
    const before = filesIn("hero");
    const result = await saveStoreSettings(undefined, heroForm([{ saved: a! }, await wide()]));
    expect(result).toMatchObject({ ok: false, fieldErrors: { hero: expect.stringMatching(/modifiée entre-temps/) } });
    expect(db.row?.heroImageKeys).toEqual([b]);
    expect(filesIn("hero")).toEqual(before);
  });

  it("image refusée (illisible) : erreur nommant l'image, aucune image ni champ enregistré", async () => {
    const before = filesIn("hero");
    const bad = new File([new Uint8Array([1, 2, 3])], "x.jpg", { type: "image/jpeg" });
    const result = await saveStoreSettings(undefined, heroForm([await wide(), bad], { storeName: "Nouveau nom" }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { hero: expect.stringMatching(/^Image 2 de la bannière : /) } });
    expect(db.writes).toBe(0);
    expect(filesIn("hero")).toEqual(before); // la 1re, déjà traitée, a été supprimée
  });

  it("bannière non envoyée (pas modifiée) : images conservées", async () => {
    const keys = await twoSaved();
    expect(await saveStoreSettings(undefined, form({ storeName: "Autre nom" }))).toMatchObject({ ok: true });
    expect(db.row?.heroImageKeys).toEqual(keys);
  });
});
