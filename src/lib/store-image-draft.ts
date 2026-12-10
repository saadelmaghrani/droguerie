// Logo et favicon dans le formulaire des Paramètres : BROUILLON tant que « Enregistrer » n'est pas cliqué.
// Le fichier choisi (ou le retrait) reste dans le navigateur ; il part avec les autres champs à l'enregistrement
// (champs « logoAction » / « logoFile », « faviconAction » / « faviconFile »). « Annuler » : brouillon abandonné.
// Images de la bannière (jusqu'à 3, ordonnées) : src/lib/hero-images.ts.
// Logique pure (navigateur + serveur), testée par store-image-draft.test.ts.

/** Préréglage d'image (src/lib/media.ts) et clé d'erreur du formulaire. */
export type StoreImageKind = "logo" | "hero" | "favicon";
/** Images uniques (garder / retirer / remplacer) : logo, favicon. La bannière (liste) a son propre format. */
export type SingleStoreImage = "logo" | "favicon";

/** keep : image enregistrée inchangée ; remove : à retirer ; replace : nouveau fichier (aperçu local). */
export type ImageDraft = { action: "keep" } | { action: "remove" } | { action: "replace"; file: File; previewUrl: string };
export const KEEP_IMAGE: ImageDraft = { action: "keep" };

export const isImageDraftDirty = (draft: ImageDraft) => draft.action !== "keep";

/** Ajoute le brouillon d'une image aux données envoyées par « Enregistrer ». */
export function appendImageDraft(data: FormData, kind: SingleStoreImage, draft: ImageDraft): void {
  data.set(`${kind}Action`, draft.action);
  if (draft.action === "replace") data.set(`${kind}File`, draft.file);
  else data.delete(`${kind}File`);
}

/** Lecture côté serveur : valeur absente ou inconnue → keep (rien ne change). */
export function readImageDraft(data: FormData, kind: SingleStoreImage): { action: "keep" } | { action: "remove" } | { action: "replace"; file: FormDataEntryValue | null } {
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
