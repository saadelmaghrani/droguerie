// Pictogrammes ajoutés par l'admin : enregistrement (fichier nettoyé dans UPLOAD_DIR/icons), refus, suppression
// (catégories remises sur « Automatique »), service par /media avec en-têtes de sécurité.
// Base de données simulée en mémoire ; stockage dans un dossier temporaire (jamais storage/).
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "icons-test-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});

type Icon = { id: string; key: string; label: string; createdAt: Date };
const db = vi.hoisted(() => ({ icons: [] as { id: string; key: string; label: string; createdAt: Date }[], categories: [] as { id: string; icon: string | null }[] }));
vi.mock("@/lib/prisma", () => {
  const client = {
    customIcon: {
      findMany: async () => db.icons.map((i: Icon) => ({ ...i })),
      findUnique: async ({ where }: { where: { id: string } }) => db.icons.find((i: Icon) => i.id === where.id) ?? null,
      count: async ({ where }: { where: { key: string } }) => db.icons.filter((i: Icon) => i.key === where.key).length,
      create: async ({ data }: { data: { key: string; label: string } }) => {
        const row = { id: `id-${db.icons.length + 1}`, createdAt: new Date(), ...data };
        db.icons.push(row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        db.icons = db.icons.filter((i: Icon) => i.id !== where.id);
      },
    },
    category: {
      groupBy: async () => {
        const counts = new Map<string, number>();
        for (const c of db.categories) if (c.icon?.startsWith("custom-")) counts.set(c.icon, (counts.get(c.icon) ?? 0) + 1);
        return [...counts].map(([icon, n]) => ({ icon, _count: { _all: n } }));
      },
      updateMany: async ({ where, data }: { where: { icon: string }; data: { icon: null } }) => {
        const hit = db.categories.filter((c) => c.icon === where.icon);
        hit.forEach((c) => (c.icon = data.icon));
        return { count: hit.length };
      },
    },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(client),
  };
  return { prisma: client };
});
vi.mock("next/server", () => ({ connection: async () => {} }));

import { createCustomIcon, customIconExists, deleteCustomIcon, listCustomIcons } from "./custom-icons";
import { GET } from "@/app/media/[...path]/route";
import { categoryIconKey, customIconPath, isCustomIconKey } from "@/lib/category-icons";

afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));
beforeEach(() => {
  db.icons = [];
  db.categories = [];
});

const svgFile = (content: string, name = "seau.svg") => new File([content], name, { type: "image/svg+xml" });
const BUCKET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16l-2 13H6L4 7Z"/><path d="M8 7a4 4 0 0 1 8 0"/></svg>`;

describe("ajout d'un pictogramme", () => {
  it("fichier nettoyé enregistré dans UPLOAD_DIR/icons, clé custom-<hex>, ligne en base", async () => {
    const result = await createCustomIcon(svgFile(BUCKET), "  Seau  ");
    if (!result.ok) throw new Error(result.message);
    expect(isCustomIconKey(result.icon.key)).toBe(true);
    expect(result.icon.label).toBe("Seau");
    const file = path.join(UPLOADS, customIconPath(result.icon.key));
    expect(readFileSync(file, "utf8")).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.75"><path d="M4 7h16l-2 13H6L4 7Z"/><path d="M8 7a4 4 0 0 1 8 0"/></svg>',
    );
    expect(await listCustomIcons()).toEqual([{ id: result.icon.id, key: result.icon.key, label: "Seau", usageCount: 0 }]);
    expect(await customIconExists(result.icon.key)).toBe(true);
  });

  it("refus : script, fichier non texte, trop lourd, dessin invisible, nom en double (y compris intégré)", async () => {
    expect(await createCustomIcon(svgFile(`<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>`), "X1")).toMatchObject({ ok: false, message: expect.stringMatching(/script/) });
    expect(await createCustomIcon(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00])], "x.svg"), "X2")).toMatchObject({ ok: false, message: expect.stringMatching(/pas un SVG/) });
    expect(await createCustomIcon(svgFile(" ".repeat(51 * 1024) + BUCKET), "X3")).toMatchObject({ ok: false, message: expect.stringMatching(/trop lourd/) });
    expect(await createCustomIcon(svgFile(`<svg viewBox="0 0 24 24"><path d="M1 1" fill="none" stroke="none"/></svg>`), "X4")).toMatchObject({ ok: false, message: expect.stringMatching(/rien de visible/) });
    expect(await createCustomIcon(svgFile(BUCKET), "Peinture")).toMatchObject({ ok: false, message: expect.stringMatching(/intégrés/) });
    await createCustomIcon(svgFile(BUCKET), "Seau");
    expect(await createCustomIcon(svgFile(BUCKET), "SEAU")).toMatchObject({ ok: false, message: expect.stringMatching(/existe déjà/) });
    expect(await createCustomIcon(svgFile(BUCKET), "x")).toMatchObject({ ok: false });
    expect(db.icons).toHaveLength(1);
  });
});

describe("suppression d'un pictogramme", () => {
  it("les catégories qui l'utilisaient reviennent sur « Automatique » ; fichier supprimé", async () => {
    const created = await createCustomIcon(svgFile(BUCKET), "Seau");
    if (!created.ok) throw new Error(created.message);
    db.categories = [{ id: "a", icon: created.icon.key }, { id: "b", icon: created.icon.key }, { id: "c", icon: "lock" }];
    expect((await listCustomIcons())[0]!.usageCount).toBe(2);
    const file = path.join(UPLOADS, customIconPath(created.icon.key));
    expect(existsSync(file)).toBe(true);

    const result = await deleteCustomIcon(created.icon.id);
    expect(result).toEqual({ ok: true, resetCount: 2, message: "Pictogramme « Seau » supprimé. 2 catégories reviennent au pictogramme automatique." });
    expect(db.categories.map((c) => c.icon)).toEqual([null, null, "lock"]);
    expect(existsSync(file)).toBe(false);
    expect(await deleteCustomIcon(created.icon.id)).toEqual({ ok: false, message: "Ce pictogramme n'existe plus." });
    // Affichage : une catégorie remise à null retrouve sa suggestion d'après le nom.
    expect(categoryIconKey(null, "Peinture")).toBe("paint-roller");
  });
});

describe("/media/icons/<hex>.svg", () => {
  const get = (file: string) => GET(new Request(`http://localhost/media/${file}`), { params: Promise.resolve({ path: file.split("/") }) });

  it("servi en image/svg+xml avec une politique interdisant tout script", async () => {
    const created = await createCustomIcon(svgFile(BUCKET), "Seau");
    if (!created.ok) throw new Error(created.message);
    const response = await get(customIconPath(created.icon.key));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toContain('<path d="M4 7h16l-2 13H6L4 7Z"/>');
  });

  it("chemins refusés : autre extension, traversée de dossier, nom non généré", async () => {
    for (const file of ["icons/../../.env", "icons/abc.svg", `icons/${"a".repeat(32)}.svg.html`, `icons/${"A".repeat(32)}.svg`, "icons/x.png"]) {
      expect((await get(file)).status, file).toBe(404);
    }
    expect((await get(`icons/${"a".repeat(32)}.svg`)).status).toBe(404); // inexistant
  });
});
