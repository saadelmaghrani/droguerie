import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detailCrop, enforceWhiteBackground, PACK_RULE, PAIR_RULE, scenePrompt, SINGLE_ITEM_RULE, whitenNearWhite, REFERENCE_RULE } from "./scenes-openai";
import { cutoutModelPath } from "./studio-cutout";

describe("photos « Générées par l'IA » : fond blanc par défaut", () => {
  it.each([0, 1] as const)("prompt %s (blanc) : #FFFFFF, net, sans décor, produit jamais modifié", (index) => {
    const prompt = scenePrompt(index, "white");
    expect(prompt).toContain("#FFFFFF");
    expect(prompt).toMatch(/sharp focus/);
    expect(prompt).not.toMatch(/wooden tabletop|gradient backdrop|workshop ambience/);
    expect(prompt).toMatch(/STRICT RULES/);
    expect(prompt).toMatch(/Show the SAME visible side/); // jamais de face cachée
  });

  it("image 1 = packshot entier centré ; image 2 = gros plan (consignes distinctes)", () => {
    for (const background of ["white", "scene"] as const) {
      const [first, second] = [scenePrompt(0, background), scenePrompt(1, background)];
      expect(first).not.toBe(second);
      expect(first).toMatch(/whole product stays visible and uncropped/);
      expect(first).not.toMatch(/close-up/i);
      expect(second).not.toMatch(/whole product stays visible and uncropped/);
      expect(second).toMatch(/tight close-up/);
      expect(second).toMatch(/cut off by the borders/);
    }
    expect(scenePrompt(0, "white")).toMatch(/centered/);
  });

  it("un seul exemplaire par défaut ; tous les articles si lot / pack", () => {
    expect(scenePrompt(0, "white")).toContain(SINGLE_ITEM_RULE);
    expect(SINGLE_ITEM_RULE).toMatch(/exactly ONE single unit/);
    expect(scenePrompt(1, "scene", false)).toContain(PACK_RULE);
    expect(scenePrompt(1, "scene", false)).not.toContain(SINGLE_ITEM_RULE);
  });

  it("paire : l'image 2 est demandée nettement différente, sans face cachée", () => {
    for (const background of ["white", "scene"] as const) {
      expect(scenePrompt(0, background)).not.toContain(PAIR_RULE);
      expect(scenePrompt(1, background)).toContain(PAIR_RULE);
    }
    expect(PAIR_RULE).toMatch(/CLEARLY DIFFERENT/);
    expect(PAIR_RULE).toMatch(/must not reveal any side/);
    expect(PAIR_RULE).toMatch(/must not add any text, logo or detail/);
  });

  it("gros plan garanti : packshot entier rendu par l'IA → recadrage serré (pixels existants)", async () => {
    // Produit (bleu, étiquette rouge en haut) occupant ~18 % d'une image blanche.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/>
      <rect x="402" y="262" width="220" height="500" fill="#1d4ed8"/><rect x="432" y="300" width="160" height="80" fill="#dc2626"/></svg>`;
    const input = await sharp(Buffer.from(svg)).png().toBuffer();
    const out = await sharp(await detailCrop(input)).raw().toBuffer({ resolveWithObject: true });
    expect(out.info.width).toBe(1024);
    let colored = 0;
    let red = 0;
    for (let i = 0; i < out.data.length; i += out.info.channels) {
      if (out.data[i]! < 235 || out.data[i + 1]! < 235 || out.data[i + 2]! < 235) colored++;
      if (out.data[i]! > 200 && out.data[i + 1]! < 80 && out.data[i + 2]! < 80) red++;
    }
    const pixels = out.info.width * out.info.height;
    expect(colored / pixels).toBeGreaterThan(0.4); // le produit remplit l'image (≈ 10 % avant)
    expect(red / pixels).toBeGreaterThan(0.08); // l'étiquette (partie haute) est dans le cadre, agrandie
    // Couleurs réelles conservées (aucune invention, seulement un recadrage)
    expect(red).toBeGreaterThan(0);
  });

  it("gros plan déjà rendu par l'IA : image inchangée", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#1d4ed8"/><rect x="100" y="100" width="300" height="120" fill="#dc2626"/></svg>`;
    const input = await sharp(Buffer.from(svg)).png().toBuffer();
    expect((await detailCrop(input)).equals(input)).toBe(true);
  });
  it("photos de référence : la 1re est reproduite, les autres servent seulement aux détails exacts", () => {
    expect(scenePrompt(0, "white", true, 0)).not.toContain("REFERENCE PHOTOS");
    const prompt = scenePrompt(0, "white", true, 2);
    expect(prompt).toContain(REFERENCE_RULE);
    expect(REFERENCE_RULE).toMatch(/FIRST input image is the product photo to reproduce/);
    expect(REFERENCE_RULE).toMatch(/Never show a side that is visible only\s+in a reference photo/);
    // Le garde-fou « produit strictement identique » reste présent.
    expect(prompt).toMatch(/the product must remain exactly as in the original photo/);
  });
  it("décor seulement sur choix explicite « scene »", () => {
    expect(scenePrompt(0, "scene")).toMatch(/wooden tabletop/);
  });

  it("quasi-blanc → blanc pur, le produit (couleurs) inchangé", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#f6f6f4"/><rect x="30" y="30" width="40" height="40" fill="#d62828"/></svg>`;
    const out = await sharp(await whitenNearWhite(await sharp(Buffer.from(svg)).png().toBuffer())).raw().toBuffer({ resolveWithObject: true });
    expect([...out.data.subarray(0, 3)]).toEqual([255, 255, 255]);
    const center = (50 * 100 + 50) * 3;
    expect([...out.data.subarray(center, center + 3)]).toEqual([214, 40, 40]);
  });
});

describe.skipIf(!existsSync(cutoutModelPath()))("garantie après génération (détourage local)", () => {
  it("image IA « presque blanche » et décentrée → carré #FFFFFF, produit centré", async () => {
    // Ce que renvoie souvent un générateur : fond #F4F4F2 avec voile gris, produit décalé vers la droite.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
      <defs><radialGradient id="v" cx="0.5" cy="0.5" r="0.8"><stop offset="0" stop-color="#f7f7f5"/><stop offset="1" stop-color="#e4e4e2"/></radialGradient></defs>
      <rect width="1024" height="1024" fill="url(#v)"/>
      <rect x="560" y="250" width="260" height="520" rx="30" fill="#2563eb"/>
      <rect x="590" y="420" width="200" height="160" fill="#fff"/>
      <text x="690" y="515" font-size="44" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#b91c1c">JAVEL</text>
    </svg>`;
    const out = await sharp(await enforceWhiteBackground(await sharp(Buffer.from(svg)).png().toBuffer())).raw().toBuffer({ resolveWithObject: true });
    const side = out.info.width;
    expect(out.info.height).toBe(side);
    for (const [x, y] of [[0, 0], [side - 1, 0], [0, side - 1], [side - 1, side - 1], [5, Math.round(side / 2)]]) {
      const i = (y! * side + x!) * out.info.channels;
      expect([...out.data.subarray(i, i + 3)]).toEqual([255, 255, 255]);
    }
    // Produit (bleu) centré horizontalement : premières / dernières colonnes bleues symétriques.
    const row = Math.round(side / 2);
    const blue = (x: number) => {
      const i = (row * side + x) * out.info.channels;
      return out.data[i + 2]! > 180 && out.data[i]! < 90;
    };
    let first = 0;
    while (first < side && !blue(first)) first++;
    let last = side - 1;
    while (last > 0 && !blue(last)) last--;
    expect(Math.abs(first - (side - 1 - last))).toBeLessThan(side * 0.02);
  });
});
