import { describe, expect, it } from "vitest";
import { OPENING_HOURS_MAX, openingHoursLines, parseOpeningHours, validateOpeningHours } from "./opening-hours";

describe("horaires d'ouverture", () => {
  it("vide ou espaces → aucune ligne (bloc masqué)", () => {
    expect(parseOpeningHours(null)).toEqual([]);
    expect(parseOpeningHours("")).toEqual([]);
    expect(parseOpeningHours(" \n\n  \r\n")).toEqual([]);
  });
  it("sépare jour et horaires au premier « : » suivi d'un espace", () => {
    expect(parseOpeningHours("Lundi – Vendredi : 8h30 – 19h00\r\nSamedi: 9:00 - 13:00\n\nDimanche   fermé  ")).toEqual([
      { label: "Lundi – Vendredi", hours: "8h30 – 19h00" },
      { label: "Samedi", hours: "9:00 - 13:00" },
      { label: "Dimanche fermé", hours: null },
    ]);
  });
  it("ne coupe pas une heure « 8:30 » sans espace", () => {
    expect(parseOpeningHours("Tous les jours 8:30-18:00")).toEqual([{ label: "Tous les jours 8:30-18:00", hours: null }]);
  });
  it("validation : longueur et nombre de lignes", () => {
    expect(validateOpeningHours("")).toBeNull();
    expect(validateOpeningHours("Lundi : 8h\nMardi : 8h")).toBeNull();
    expect(validateOpeningHours("x".repeat(OPENING_HOURS_MAX + 1))).toMatch(/caractères/);
    expect(validateOpeningHours(Array.from({ length: 8 }, (_, i) => `L${i}`).join("\n"))).toMatch(/lignes/);
    expect(openingHoursLines("a\n\n\nb")).toEqual(["a", "b"]);
  });
});
