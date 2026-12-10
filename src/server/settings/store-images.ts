// Logo, favicon et images de la bannière : appliqués avec les autres paramètres, au clic sur « Enregistrer » (saveStoreSettings).
//  1. prepareStoreImages : vérifie la demande (3 images au plus…) et traite les NOUVEAUX fichiers (WebP) AVANT
//     la transaction ; une erreur → rien n'est enregistré, fichiers déjà produits supprimés ;
//  2. updateStoreSettings (service.ts) : UNE transaction (ligne verrouillée, champs + clés d'images) ;
//  3. après validation seulement : removeUnusedImages supprime les fichiers qui ne servent plus ;
//     si la transaction échoue : discardStoreImages supprime les fichiers créés à l'étape 1 (l'existant est intact).
import "server-only";

import { parseHeroPlan } from "@/lib/hero-images";
import { readImageDraft, type StoreImageKind } from "@/lib/store-image-draft";
import { deleteImageFiles, processImage, readUploadedFile } from "@/server/media/images";
import type { StoreImageChanges, StoreImageState } from "./service";

type Created = { kind: StoreImageKind; key: string }[];

export async function discardStoreImages(created: Created): Promise<void> {
  await Promise.all(created.map((c) => deleteImageFiles(c.key, c.kind).catch(() => {})));
}

export async function prepareStoreImages(
  formData: FormData,
  current: StoreImageState,
): Promise<{ ok: true; changes: StoreImageChanges; created: Created; keptHeroKeys: string[] } | { ok: false; kind: StoreImageKind; error: string }> {
  const changes: StoreImageChanges = {};
  const created: Created = [];
  const fail = async (kind: StoreImageKind, error: string) => {
    await discardStoreImages(created);
    return { ok: false as const, kind, error };
  };
  const process = async (kind: StoreImageKind, value: FormDataEntryValue | null) => {
    const upload = readUploadedFile(value);
    const processed = upload.ok ? await processImage(upload.file, kind) : upload;
    if (processed.ok) created.push({ kind, key: processed.image.key });
    return processed;
  };

  // Logo : garder, retirer ou remplacer.
  const logo = readImageDraft(formData, "logo");
  if (logo.action === "remove") changes.logoKey = null;
  if (logo.action === "replace") {
    const processed = await process("logo", logo.file);
    if (!processed.ok) return fail("logo", `Logo : ${processed.error}`);
    changes.logoKey = processed.image.key;
  }

  // Favicon (icône de l'onglet) : idem ; retiré → icône par défaut du site.
  const favicon = readImageDraft(formData, "favicon");
  if (favicon.action === "remove") changes.faviconKey = null;
  if (favicon.action === "replace") {
    const processed = await process("favicon", favicon.file);
    if (!processed.ok) return fail("favicon", `Favicon : ${processed.error}`);
    changes.faviconKey = processed.image.key;
  }

  // Bannière : liste finale ordonnée (images gardées + nouveaux fichiers), 3 au plus.
  const hero = parseHeroPlan(formData, current.heroImageKeys);
  if (!hero.ok) return fail("hero", hero.error);
  const keptHeroKeys: string[] = [];
  if (hero.plan) {
    const keys: string[] = [];
    for (const [i, item] of hero.plan.entries()) {
      if ("saved" in item) {
        keys.push(item.saved);
        keptHeroKeys.push(item.saved);
        continue;
      }
      const processed = await process("hero", item.file);
      if (!processed.ok) return fail("hero", `Image ${i + 1} de la bannière : ${processed.error}`);
      keys.push(processed.image.key);
    }
    changes.heroImageKeys = keys;
  }
  return { ok: true, changes, created, keptHeroKeys };
}

/**
 * APRÈS la validation de la transaction : fichiers des images remplacées ou retirées supprimés (au mieux :
 * un échec est journalisé, il ne remet pas en cause l'enregistrement).
 */
export async function removeUnusedImages(previous: StoreImageState, changes: StoreImageChanges): Promise<void> {
  const unused: Created = [];
  if ("logoKey" in changes && previous.logoKey && changes.logoKey !== previous.logoKey) unused.push({ kind: "logo", key: previous.logoKey });
  if ("faviconKey" in changes && previous.faviconKey && changes.faviconKey !== previous.faviconKey) unused.push({ kind: "favicon", key: previous.faviconKey });
  if (changes.heroImageKeys) {
    for (const key of previous.heroImageKeys) if (!changes.heroImageKeys.includes(key)) unused.push({ kind: "hero", key });
  }
  for (const { kind, key } of unused) {
    await deleteImageFiles(key, kind).catch((error) => console.error("[paramètres] ancienne image non supprimée :", error));
  }
}
