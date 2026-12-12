// Test d'intégration du détourage : nécessite le modèle (npm run ai:model), sinon ignoré.
import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { alphaBounds, dropGhostFragments, isolateMainCopy, composeMontage, composeWhite, MIN_STUDIO_SIDE, cutoutMask, cutoutModelPath, cutoutProduct, FILL_RATIO, MAX_UNCERTAIN_RATIO, MIN_SOLID_FILL, solidSilhouette, montageLayout, refineAlpha, STUDIO_BACKGROUND, straightenAngle, studioFromCutout, uncertainRatio } from "./studio-cutout";

// Photo « amateur » synthétique : produit (flacon bleu + étiquette avec texte) sur un fond beige dégradé.
async function fakeProductPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cdbb9e"/><stop offset="1" stop-color="#8f7d63"/></linearGradient></defs>
    <rect width="900" height="900" fill="url(#g)"/>
    <rect x="390" y="150" width="120" height="90" rx="10" fill="#1d4ed8"/>
    <rect x="300" y="230" width="300" height="520" rx="40" fill="#2563eb"/>
    <rect x="320" y="380" width="260" height="200" fill="#ffffff"/>
    <text x="450" y="470" font-size="56" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#b91c1c">JAVEL</text>
    <text x="450" y="540" font-size="36" font-family="Arial" text-anchor="middle" fill="#111">5 L</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe.skipIf(!existsSync(cutoutModelPath()))("détourage fond studio", () => {
  it("détecte le produit et laisse ses pixels STRICTEMENT identiques", async () => {
    const photo = await fakeProductPhoto();
    const { data: rgb, info } = await sharp(photo).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = refineAlpha(await cutoutMask(rgb, info.width, info.height));
    const box = alphaBounds(alpha, info.width, info.height)!;
    expect(box).not.toBeNull();
    // Le produit (x 300–600, y 150–750) est trouvé, à quelques pixels près.
    expect(Math.abs(box.left - 300)).toBeLessThan(15);
    expect(Math.abs(box.top - 150)).toBeLessThan(15);
    expect(Math.abs(box.left + box.width - 600)).toBeLessThan(15);
    expect(Math.abs(box.top + box.height - 750)).toBeLessThan(15);

    const result = await studioFromCutout(photo);
    const out = await sharp(result).raw().toBuffer({ resolveWithObject: true });
    const side = out.info.width;
    expect(out.info.height).toBe(side); // image carrée
    const offX = Math.round((side - box.width) / 2) - box.left;
    const offY = Math.round((side - box.height) / 2) - box.top;

    // Chaque pixel opaque du produit (dont l'étiquette « JAVEL 5 L ») est recopié à l'identique.
    let compared = 0;
    let different = 0;
    for (let y = box.top; y < box.top + box.height; y++) {
      for (let x = box.left; x < box.left + box.width; x++) {
        if (alpha[y * info.width + x] !== 255) continue;
        compared++;
        const i = (y * info.width + x) * 3;
        const j = ((y + offY) * side + (x + offX)) * out.info.channels;
        if (rgb[i] !== out.data[j] || rgb[i + 1] !== out.data[j + 1] || rgb[i + 2] !== out.data[j + 2]) different++;
      }
    }
    expect(compared).toBeGreaterThan(100_000);
    expect(different).toBe(0);

    // Coin = fond studio uniforme (l'ancien fond beige a disparu).
    expect([...out.data.subarray(0, 3)]).toEqual([STUDIO_BACKGROUND.r, STUDIO_BACKGROUND.g, STUDIO_BACKGROUND.b]);
  });

  it.each(["studio", "table"] as const)("montage « %s » : produit posé à l'identique sur le décor", async (style) => {
    const photo = await fakeProductPhoto();
    const cut = await cutoutProduct(photo);
    const product = await sharp(cut.png).raw().toBuffer({ resolveWithObject: true }); // RGBA, pixels d'origine
    const montage = await sharp(await composeMontage(cut, style)).raw().toBuffer({ resolveWithObject: true });
    const { side, left, top } = montageLayout(cut, style);
    expect(montage.info.width).toBe(side);
    let compared = 0;
    let different = 0;
    for (let y = 0; y < cut.height; y++) {
      for (let x = 0; x < cut.width; x++) {
        const i = (y * cut.width + x) * 4;
        if (product.data[i + 3] !== 255) continue; // bords fondus : non comparés
        compared++;
        const j = ((top + y) * side + (left + x)) * montage.info.channels;
        if (product.data[i] !== montage.data[j] || product.data[i + 1] !== montage.data[j + 1] || product.data[i + 2] !== montage.data[j + 2]) different++;
      }
    }
    expect(compared).toBeGreaterThan(100_000);
    expect(different).toBe(0);
  });

  it("refuse une photo sans produit (image unie)", async () => {
    const blank = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#cccccc" } }).png().toBuffer();
    await expect(studioFromCutout(blank)).rejects.toMatchObject({ kind: "no_subject" });
  });
});

/** Masque d'un rectangle w×h tourné de `deg` degrés (sens horaire, y vers le bas), centré. */
function rotatedRect(size: number, w: number, h: number, deg: number): Buffer {
  const mask = Buffer.alloc(size * size);
  const a = (deg * Math.PI) / 180;
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const u = dx * Math.cos(a) + dy * Math.sin(a);
      const v = -dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2) mask[y * size + x] = 255;
    }
  }
  return mask;
}

describe("redressement automatique (axe principal de la silhouette)", () => {
  it.each([10, -8, 4])("objet allongé penché de %s° → angle détecté", (deg) => {
    expect(straightenAngle(rotatedRect(400, 330, 70, deg), 400, 400)).toBeCloseTo(deg, 0);
  });

  it("objet vertical penché (axe proche de 90°) → écart à la verticale", () => {
    expect(straightenAngle(rotatedRect(400, 70, 330, 10), 400, 400)).toBeCloseTo(10, 0);
  });

  it("ne touche pas : déjà droit, forme trapue (meuleuse…), ou posé en diagonale exprès (> 12°)", () => {
    expect(straightenAngle(rotatedRect(400, 330, 70, 1), 400, 400)).toBe(0);
    expect(straightenAngle(rotatedRect(400, 240, 110, 8), 400, 400)).toBe(0);
    expect(straightenAngle(rotatedRect(400, 330, 60, 25), 400, 400)).toBe(0);
  });

  it("contour incertain (visuel publicitaire) → refusé au-delà de 35 %", () => {
    expect(uncertainRatio(Buffer.from([0, 0, 255, 255, 255, 120]))).toBeCloseTo(0.25, 2);
    expect(uncertainRatio(Buffer.from([0, 100, 120, 255]))).toBeGreaterThan(MAX_UNCERTAIN_RATIO);
  });
});

describe.skipIf(!existsSync(cutoutModelPath()))("photo studio : produit penché sur un établi", () => {
  it("redresse, centre sur un carré blanc avec ~12 % de marge", async () => {
    // Clé plate grise penchée de 9° sur un plan de travail en bois (photo « prise à la va-vite »).
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="800">
      <rect width="1000" height="800" fill="#a0784f"/>
      <g stroke="#8a6440" stroke-width="6">${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${i * 70}" x2="1000" y2="${i * 70 + 30}"/>`).join("")}</g>
      <g transform="rotate(9 500 400)">
        <rect x="200" y="350" width="600" height="100" rx="20" fill="#d1d5db" stroke="#374151" stroke-width="8"/>
        <text x="500" y="415" font-size="48" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#1f2937">TOTAL 24mm</text>
      </g>
    </svg>`;
    const photo = await sharp(Buffer.from(svg)).png().toBuffer();
    const cut = await cutoutProduct(photo);
    // Redressé : nettement plus large que haut (penchée, sa boîte serait ~ 610 × 190).
    expect(cut.width / cut.height).toBeGreaterThan(4.6);

    const out = await sharp(await studioFromCutout(photo)).raw().toBuffer({ resolveWithObject: true });
    const side = out.info.width;
    expect(out.info.height).toBe(side);
    // Fond blanc pur aux 4 coins.
    for (const [x, y] of [[0, 0], [side - 1, 0], [0, side - 1], [side - 1, side - 1]]) {
      const i = (y! * side + x!) * out.info.channels;
      expect([...out.data.subarray(i, i + 3)]).toEqual([255, 255, 255]);
    }
    // Marge latérale ≈ 12 % (le produit, plus large que haut, touche la largeur maximale).
    const margin = (side - cut.width) / 2 / side;
    expect(margin).toBeCloseTo((1 - FILL_RATIO) / 2, 2);
  });
});

describe("cadrage studio", () => {
  it("petit produit agrandi : occupe toujours 76 % d'un carré d'au moins 600 px", async () => {
    const png = await sharp({ create: { width: 120, height: 60, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
    const out = await sharp(await composeWhite({ png, width: 120, height: 60 })).raw().toBuffer({ resolveWithObject: true });
    expect(out.info.width).toBe(MIN_STUDIO_SIDE);
    expect(out.info.height).toBe(MIN_STUDIO_SIDE);
    // Ligne du milieu : premier pixel rouge à ~12 % du bord gauche.
    const y = Math.round(MIN_STUDIO_SIDE / 2);
    let first = -1;
    for (let x = 0; x < MIN_STUDIO_SIDE; x++) {
      const i = (y * MIN_STUDIO_SIDE + x) * out.info.channels;
      if (out.data[i]! > 150 && out.data[i + 1]! < 80) { first = x; break; }
    }
    expect(first / MIN_STUDIO_SIDE).toBeCloseTo((1 - FILL_RATIO) / 2, 2);
  });
});

/** Masque avec des rectangles pleins [x, y, w, h]. */
function rects(width: number, height: number, list: [number, number, number, number][]): Buffer {
  const mask = Buffer.alloc(width * height);
  for (const [x0, y0, w, h] of list) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) mask[y * width + x] = 255;
  return mask;
}
const count = (mask: Buffer, x0: number, x1: number) => {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] && i % 600 >= x0 && i % 600 < x1) n++;
  return n;
};

describe("un seul exemplaire (copies identiques séparées)", () => {
  it("3 pinces côte à côte → seule celle du centre est gardée", () => {
    const mask = rects(600, 400, [[40, 80, 120, 260], [240, 70, 120, 270], [440, 80, 120, 260]]);
    const out = isolateMainCopy(mask, 600, 400)!;
    expect(out).not.toBeNull();
    expect(count(out, 0, 200)).toBe(0);
    expect(count(out, 400, 600)).toBe(0);
    expect(count(out, 200, 400)).toBe(120 * 270); // l'exemplaire principal, entier
  });

  it("2 silhouettes identiques (paire de gants) → gardées", () => {
    expect(isolateMainCopy(rects(600, 400, [[60, 80, 200, 240], [340, 80, 200, 240]]), 600, 400)).toBeNull();
  });

  it("objets différents (perceuse + batterie + chargeur) → gardés", () => {
    expect(isolateMainCopy(rects(600, 400, [[20, 40, 300, 300], [360, 200, 80, 60], [470, 150, 110, 120]]), 600, 400)).toBeNull();
  });
});

describe("fragments fantômes", () => {
  it("morceau détaché et pâle (bout d'enseigne) supprimé ; accessoire net conservé", () => {
    const mask = rects(600, 400, [[100, 50, 200, 300], [420, 300, 60, 30], [420, 60, 40, 40]]);
    for (let y = 300; y < 330; y++) for (let x = 420; x < 480; x++) mask[y * 600 + x] = 90; // pâle
    const out = dropGhostFragments(mask, 600, 400);
    expect(out[315 * 600 + 450]).toBe(0); // fantôme retiré
    expect(out[80 * 600 + 440]).toBe(255); // accessoire opaque gardé
    expect(out[200 * 600 + 200]).toBe(255); // produit intact
  });
});

describe("silhouette pleine (emballage imprimé : contour incertain mais objet compact)", () => {
  /** Masque w × h : `paint(x, y)` donne la valeur (0 = fond, 255 = sûr, entre les deux = incertain). */
  const mask = (w: number, h: number, paint: (x: number, y: number) => number) => {
    const m = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = paint(x, y);
    return m;
  };
  const inBox = (x: number, y: number) => x >= 20 && x < 80 && y >= 10 && y < 90;

  it("boîte : zones incertaines + trous à l'intérieur (produit imprimé) → silhouette entièrement opaque, fond à 0", () => {
    // Bord net, intérieur à moitié « incertain » (120) avec un trou (0) : ce que donne ISNet sur la boîte « Blender Jar ».
    const alpha = mask(100, 100, (x, y) => (!inBox(x, y) ? 0 : x < 24 || x > 75 || y < 14 || y > 85 ? 255 : x < 40 && y > 50 ? 0 : 120));
    const solid = solidSilhouette(alpha, 100, 100)!;
    expect(solid).not.toBeNull();
    for (const [x, y] of [[30, 60], [50, 50], [22, 12], [78, 88]]) expect(solid[y! * 100 + x!]).toBe(255); // trou + incertain → plein
    for (const [x, y] of [[5, 5], [90, 50], [50, 95]]) expect(solid[y! * 100 + x!]).toBe(0); // dehors : fond
  });

  it("forme NON compacte (moins de 85 % de son rectangle : L, objets épars) → null (détourage refusé)", () => {
    const l = mask(100, 100, (x, y) => ((x >= 10 && x < 30 && y >= 10 && y < 90) || (x >= 10 && x < 90 && y >= 70 && y < 90) ? 150 : 0));
    expect(solidSilhouette(l, 100, 100)).toBeNull();
    expect(MIN_SOLID_FILL).toBe(0.85);
  });

  it("silhouette vide ou minuscule → null", () => {
    expect(solidSilhouette(Buffer.alloc(100 * 100), 100, 100)).toBeNull();
    expect(solidSilhouette(mask(100, 100, (x, y) => (x === 50 && y === 50 ? 255 : 0)), 100, 100)).toBeNull();
  });

  it("anneau (objet creux fermé) : intérieur rempli", () => {
    const ring = mask(100, 100, (x, y) => (inBox(x, y) && !(x >= 30 && x < 70 && y >= 25 && y < 75) ? 200 : 0));
    expect(solidSilhouette(ring, 100, 100)![50 * 100 + 50]).toBe(255);
  });
});

