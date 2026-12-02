// Montages « produit d'origine » (section Photos). Le rendu complet nécessite le modèle de détourage
// (npm run ai:model), sinon ces tests-là sont ignorés.
import { existsSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { composeMontage, cutoutModelPath, cutoutProduct, montageLayout } from "@/server/ai/studio-cutout";
import { createMontages, MONTAGE_MAX_SIDE } from "./montage";

// Flacon bleu avec étiquette sur fond beige (même photo synthétique que studio-cutout.test.ts).
async function fakeProductPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cdbb9e"/><stop offset="1" stop-color="#8f7d63"/></linearGradient></defs>
    <rect width="900" height="900" fill="url(#g)"/>
    <rect x="390" y="150" width="120" height="90" rx="10" fill="#1d4ed8"/>
    <rect x="300" y="230" width="300" height="520" rx="40" fill="#2563eb"/>
    <rect x="320" y="380" width="260" height="200" fill="#ffffff"/>
    <text x="450" y="470" font-size="56" font-family="Arial" font-weight="bold" text-anchor="middle" fill="#b91c1c">JAVEL</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 95 }).toBuffer();
}

describe("montages : entrées refusées", () => {
  it("aucun décor choisi", async () => {
    expect(await createMontages(await fakeProductPhoto(), [], 0, "")).toEqual({ ok: false, message: "Choisissez au moins un décor." });
  });
  it("SVG ou fichier illisible refusés (vrai format vérifié)", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300"/></svg>');
    expect(await createMontages(svg, ["studio"], 0, "")).toMatchObject({ ok: false, message: expect.stringMatching(/Format non accepté/) });
    expect(await createMontages(Buffer.from("pas une image"), ["studio"], 0, "")).toMatchObject({ ok: false });
  });
});

describe.skipIf(!existsSync(cutoutModelPath()))("montages : rendu", () => {
  it("studio + table : WebP carrés, produit d'origine conservé (aucune déformation)", async () => {
    const photo = await fakeProductPhoto();
    const result = await createMontages(photo, ["studio", "table"], 0, "Javel 5 L");
    if (!result.ok) throw new Error(result.message);
    expect(result.montages.map((m) => m.style)).toEqual(["studio", "table"]);
    const cut = await cutoutProduct(photo);
    for (const montage of result.montages) {
      const meta = await sharp(montage.webp).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(meta.height);
      expect(meta.width).toBeLessThanOrEqual(MONTAGE_MAX_SIDE);
      // Même image que le montage de référence (composeMontage, pixels testés à l'identique dans studio-cutout.test.ts),
      // à la compression WebP près : écart moyen infime sur la zone du produit.
      const reference = await sharp(await composeMontage(cut, montage.style)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const out = await sharp(montage.webp).removeAlpha().raw().toBuffer();
      const { left, top } = montageLayout(cut, montage.style);
      let diff = 0;
      let count = 0;
      for (let y = top; y < top + cut.height; y += 3) {
        for (let x = left; x < left + cut.width; x += 3) {
          const i = (y * reference.info.width + x) * 3;
          for (let c = 0; c < 3; c++) diff += Math.abs(reference.data[i + c]! - out[i + c]!);
          count += 3;
        }
      }
      expect(diff / count).toBeLessThan(3);
    }
  });

  it("rotation en attente : même montage qu'avec la photo déjà pivotée", async () => {
    const photo = await fakeProductPhoto();
    const rotatedPhoto = await sharp(photo).rotate(90).jpeg({ quality: 95 }).toBuffer();
    const pending = await createMontages(await sharp(rotatedPhoto).rotate(-90).png().toBuffer(), ["studio"], 90, "");
    const already = await createMontages(rotatedPhoto, ["studio"], 0, "");
    if (!pending.ok || !already.ok) throw new Error("montage impossible");
    const a = await sharp(pending.montages[0]!.webp).metadata();
    const b = await sharp(already.montages[0]!.webp).metadata();
    expect([a.width, a.height]).toEqual([b.width, b.height]);
    // Le flacon (vertical) couché par la rotation : montage plus large que celui de la photo non pivotée.
    const upright = await createMontages(photo, ["studio"], 0, "");
    if (!upright.ok) throw new Error(upright.message);
    expect(a.width).not.toBe((await sharp(upright.montages[0]!.webp).metadata()).width);
  });
});
