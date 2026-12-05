// Logo et image de bannière : appliqués avec les autres paramètres, au clic sur « Enregistrer » (saveStoreSettings).
//  1. prepareStoreImages : traite les nouveaux fichiers (validation, WebP) AVANT l'écriture en base ;
//     une erreur → rien n'est enregistré, fichiers déjà produits supprimés ;
//  2. la base est mise à jour en une fois (champs + clés d'images) ;
//  3. removeReplacedImages : anciens fichiers supprimés (au mieux) ; discardStoreImages si la base a échoué.
import "server-only";

import { readImageDraft, STORE_IMAGE_KINDS, type StoreImageKind } from "@/lib/store-image-draft";
import { deleteImageFiles, processImage, readUploadedFile } from "@/server/media/images";

export const IMAGE_FIELD = { logo: "logoKey", hero: "heroImageKey" } as const;
export type StoreImageChanges = { logoKey?: string | null; heroImageKey?: string | null };
type Created = { kind: StoreImageKind; key: string }[];

export async function discardStoreImages(created: Created): Promise<void> {
  await Promise.all(created.map((c) => deleteImageFiles(c.key, c.kind).catch(() => {})));
}

export async function prepareStoreImages(
  formData: FormData,
): Promise<{ ok: true; changes: StoreImageChanges; created: Created } | { ok: false; kind: StoreImageKind; error: string }> {
  const changes: StoreImageChanges = {};
  const created: Created = [];
  for (const kind of STORE_IMAGE_KINDS) {
    const draft = readImageDraft(formData, kind);
    if (draft.action === "keep") continue;
    if (draft.action === "remove") {
      changes[IMAGE_FIELD[kind]] = null;
      continue;
    }
    const upload = readUploadedFile(draft.file);
    const processed = upload.ok ? await processImage(upload.file, kind) : upload;
    if (!processed.ok) {
      await discardStoreImages(created);
      return { ok: false, kind, error: `${kind === "logo" ? "Logo" : "Image de la bannière"} : ${processed.error}` };
    }
    changes[IMAGE_FIELD[kind]] = processed.image.key;
    created.push({ kind, key: processed.image.key });
  }
  return { ok: true, changes, created };
}

/** Après l'écriture en base : fichiers des images remplacées ou retirées supprimés (un échec ne bloque rien). */
export async function removeReplacedImages(previous: { logoKey: string | null; heroImageKey: string | null } | null, changes: StoreImageChanges): Promise<void> {
  for (const kind of STORE_IMAGE_KINDS) {
    const field = IMAGE_FIELD[kind];
    const oldKey = previous?.[field];
    if (field in changes && oldKey && changes[field] !== oldKey) {
      await deleteImageFiles(oldKey, kind).catch((error) => console.error("[paramètres] ancienne image non supprimée :", error));
    }
  }
}
