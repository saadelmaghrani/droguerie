// Fond de la bannière d'accueil : 1 à 3 images (Paramètres › Bannière), voile de lisibilité localisé sous le texte.
// Composant serveur, aucun JavaScript : la 1re image est le fond fixe (chargée en priorité) ; les suivantes
// tournent en fondu CSS (src/lib/hero-images.ts → heroSlides, images de clés dans globals.css), téléchargées en
// basse priorité (après la 1re) et PAS DU TOUT si le visiteur a choisi « réduire les animations » (il ne voit que la
// 1re : <picture> leur substitue un pixel vide). Sans image : couleur principale du magasin.
import { heroSlides } from "@/lib/hero-images";
import { mediaSrcSet, mediaUrl } from "@/lib/media";

/** GIF transparent de 1 px (en ligne, aucune requête) : remplace les images 2 et 3 si les animations sont réduites. */
const EMPTY_PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

export function HeroBackground({ imageKeys }: { imageKeys: string[] }) {
  const slides = heroSlides(imageKeys);
  if (slides.length === 0) return <div className="absolute inset-0 -z-10 bg-[var(--brand)] opacity-90" aria-hidden />;
  return (
    <>
      {slides.map((slide, i) => {
        const img = (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={slide.key}
            src={mediaUrl(slide.key, 1600)}
            srcSet={mediaSrcSet(slide.key, "hero")}
            sizes="100vw"
            alt=""
            fetchPriority={i === 0 ? "high" : "low"}
            decoding={i === 0 ? undefined : "async"}
            data-hero-slide={i === 0 ? undefined : i}
            style={slide.animation ? { animation: slide.animation } : undefined}
            className={`absolute inset-0 -z-20 size-full object-cover ${i === 0 ? "" : "opacity-0"}`}
          />
        );
        return i === 0 ? (
          img
        ) : (
          <picture key={slide.key}>
            <source media="(prefers-reduced-motion: reduce)" srcSet={EMPTY_PIXEL} />
            {img}
          </picture>
        );
      })}
      {/* Image à pleine opacité, couleurs d'origine (aucun filtre) ; seul un dégradé sombre LOCALISÉ sous la colonne
          de texte (gauche, alignée sur le contenu : 43rem = marge + largeur du titre) assure la lisibilité du
          texte blanc (contraste mesuré ≥ 4,5:1 même sur une photo à fond blanc), puis s'efface vers la droite.
          Mobile : le texte occupe toute la largeur, le voile (léger) aussi. Commun à toutes les images. */}
      <div
        className="absolute inset-y-0 left-0 -z-10 w-full bg-[linear-gradient(180deg,rgb(2_6_23/0.55),rgb(2_6_23/0.62))] sm:w-[calc(max(0px,(100vw-72rem)/2)+43rem+14rem)] sm:bg-[linear-gradient(90deg,rgb(2_6_23/0.6)_calc(100%-14rem),rgb(2_6_23/0.3)_calc(100%-7rem),transparent)]"
        aria-hidden
        data-hero-scrim
      />
    </>
  );
}
