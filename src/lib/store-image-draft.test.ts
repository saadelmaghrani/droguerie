import { describe, expect, it } from "vitest";
import { appendImageDraft, isImageDraftDirty, KEEP_IMAGE, readImageDraft, removeDraft, type ImageDraft } from "./store-image-draft";

const file = new File([new Uint8Array([1, 2, 3])], "logo.png", { type: "image/png" });
const replace: ImageDraft = { action: "replace", file, previewUrl: "blob:x" };

describe("brouillon du logo / de l'image de bannière", () => {
  it("rien de choisi : formulaire non modifié, rien envoyé de plus que « keep »", () => {
    expect(isImageDraftDirty(KEEP_IMAGE)).toBe(false);
    const data = new FormData();
    appendImageDraft(data, "logo", KEEP_IMAGE);
    expect(readImageDraft(data, "logo")).toEqual({ action: "keep" });
    expect(data.get("logoFile")).toBeNull();
  });
  it("fichier choisi : modification en attente, fichier envoyé seulement avec « Enregistrer »", () => {
    expect(isImageDraftDirty(replace)).toBe(true);
    const data = new FormData();
    appendImageDraft(data, "logo", replace);
    const read = readImageDraft(data, "logo");
    expect(read.action).toBe("replace");
    expect(read.action === "replace" && (read.file as File).name).toBe("logo.png");
    expect(readImageDraft(data, "hero")).toEqual({ action: "keep" }); // l'autre image n'est pas touchée
  });
  it("retrait : image enregistrée → à retirer ; simple choix non enregistré → retour à l'état enregistré", () => {
    expect(removeDraft("settings/logo/abc")).toEqual({ action: "remove" });
    expect(removeDraft(null)).toEqual(KEEP_IMAGE);
    const data = new FormData();
    appendImageDraft(data, "hero", replace);
    appendImageDraft(data, "hero", { action: "remove" });
    expect(readImageDraft(data, "hero")).toEqual({ action: "remove" });
    expect(data.get("heroFile")).toBeNull(); // le fichier précédemment choisi n'est plus envoyé
  });
  it("valeur inconnue ou falsifiée : rien ne change", () => {
    const data = new FormData();
    data.set("logoAction", "delete-everything");
    expect(readImageDraft(data, "logo")).toEqual({ action: "keep" });
  });
});
