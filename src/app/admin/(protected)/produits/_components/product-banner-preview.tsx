// Aperçu de la bannière animée d'un produit, SANS IA (src/server/media/product-banner.ts : photos réelles) : GIF en boucle,
// ou bannière fixe (WebP) si l'encodage GIF a échoué ; lien de téléchargement (réseaux sociaux, vitrine, WhatsApp).
import { Download, Film } from "lucide-react";

export function ProductBannerPreview({
  url,
  format,
  bytes,
  fileName,
}: {
  url: string;
  format: "gif" | "webp";
  bytes?: number;
  /** Nom du fichier téléchargé, sans extension (ex. slug du produit). */
  fileName: string;
}) {
  const size = bytes ? ` · ${Math.max(1, Math.round(bytes / 1024))} Ko` : "";
  return (
    <div className="grid gap-2" data-product-banner={format}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Film className="size-4 text-muted-foreground" aria-hidden />
          {format === "gif" ? "Bannière animée (GIF)" : "Bannière (image fixe)"}
          <span className="font-normal text-muted-foreground">
            960 × 480{size}
          </span>
        </span>
        <a href={url} download={`${fileName || "banniere"}.${format}`} className="inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2 hover:no-underline">
          <Download className="size-3.5" aria-hidden />
          Télécharger
        </a>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- GIF animé : servi tel quel (pas d'optimisation Next) */}
      <img src={url} alt="Bannière du produit" width={960} height={480} loading="lazy" className="aspect-[2/1] w-full max-w-md rounded-lg border bg-white object-contain" />
      <p className="text-xs text-muted-foreground">
        {format === "gif"
          ? "Vos photos du produit, en fondu. À utiliser sur les réseaux sociaux, WhatsApp ou en vitrine."
          : "L'animation n'a pas pu être créée : bannière fixe à la place."}
      </p>
    </div>
  );
}
