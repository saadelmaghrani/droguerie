// Logo et image de bannière dans le formulaire des Paramètres : BROUILLON tant que « Enregistrer » n'est pas cliqué.
// Le fichier choisi (ou le retrait) reste dans le navigateur ; il part avec les autres champs à l'enregistrement
// (champs « logoAction » / « logoFile », « heroAction » / « heroFile »). « Annuler » : brouillon abandonné.
// Logique pure (navigateur + serveur), testée par store-image-draft.test.ts.

export type StoreImageKind = "logo" | "hero";
export const STORE_IMAGE_KINDS: StoreImageKind[] = ["logo", "hero"];

/** keep : image enregistrée inchangée ; remove : à retirer ; replace : nouveau fichier (aperçu local). */
export type ImageDraft = { action: "keep" } | { action: "remove" } | { action: "replace"; file: File; previewUrl: string };
export const KEEP_IMAGE: ImageDraft = { action: "keep" };

export const isImageDraftDirty = (draft: ImageDraft) => draft.action !== "keep";

/** Ajoute le brouillon d'une image aux données envoyées par « Enregistrer ». */
export function appendImageDraft(data: FormData, kind: StoreImageKind, draft: ImageDraft): void {
  data.set(`${kind}Action`, draft.action);
  if (draft.action === "replace") data.set(`${kind}File`, draft.file);
  else data.delete(`${kind}File`);
}

/** Lecture côté serveur : valeur absente ou inconnue → keep (rien ne change). */
export function readImageDraft(data: FormData, kind: StoreImageKind): { action: "keep" } | { action: "remove" } | { action: "replace"; file: FormDataEntryValue | null } {
  const action = data.get(`${kind}Action`);
  if (action === "remove") return { action: "remove" };
  if (action === "replace") return { action: "replace", file: data.get(`${kind}File`) };
  return { action: "keep" };
}

/**
 * « Retirer » dans le brouillon : une image enregistrée → à retirer ; un fichier seulement choisi (rien
 * d'enregistré) → retour à l'état enregistré (aucune image).
 */
export function removeDraft(savedKey: string | null): ImageDraft {
  return savedKey ? { action: "remove" } : KEEP_IMAGE;
}
