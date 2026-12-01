import { describe, expect, it } from "vitest";
import { nextRotation, parsePendingRotations, parseRotation, rotatedSize, sharpAngle } from "./image-rotation";

const KEY = "products/0192a0b1-1c2d-7e3f-8a9b-0c1d2e3f4a5b/0123456789abcdef0123456789abcdef";

describe("rotation en attente", () => {
  it("quarts de tour cumulés dans les deux sens, 4 clics = retour à 0", () => {
    expect(nextRotation(0, "right")).toBe(90);
    expect(nextRotation(0, "left")).toBe(270);
    expect(nextRotation(270, "right")).toBe(0);
    let r = nextRotation(0, "right");
    for (let i = 0; i < 3; i++) r = nextRotation(r, "right");
    expect(r).toBe(0);
    expect(nextRotation(nextRotation(0, "left"), "right")).toBe(0);
  });
  it("valeurs reçues : seulement 0 / 90 / 180 / 270", () => {
    expect(parseRotation("90")).toBe(90);
    expect(parseRotation(270)).toBe(270);
    expect(parseRotation("0")).toBe(0);
    for (const bad of ["45", "-90", "360", "", null, undefined, "abc", 90.5]) expect(parseRotation(bad)).toBeNull();
  });
  it("dimensions inversées pour 90° / 270°", () => {
    expect(rotatedSize(1200, 600, 90)).toEqual({ width: 600, height: 1200 });
    expect(rotatedSize(1200, 600, 270)).toEqual({ width: 600, height: 1200 });
    expect(rotatedSize(1200, 600, 180)).toEqual({ width: 1200, height: 600 });
  });
  it("angle sharp : 270 → -90", () => {
    expect([sharpAngle(90), sharpAngle(180), sharpAngle(270)]).toEqual([90, 180, -90]);
  });
  it("rotations du formulaire : clés de stockage valides uniquement, 0 et excédent ignorés", () => {
    const m = parsePendingRotations({ [KEY]: 90, [KEY.replace("01234", "fffff")]: "0", "../../.env": 90, "products/x/y": 180 });
    expect([...m.entries()]).toEqual([[KEY, 90]]);
    expect(parsePendingRotations(null).size).toBe(0);
    expect(parsePendingRotations([90]).size).toBe(0);
    const many = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [KEY.slice(0, -1) + i.toString(16), 180]));
    expect(parsePendingRotations(many).size).toBe(3);
  });
});
