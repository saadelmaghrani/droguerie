// Petits articles vendus en boîte / sachet / blister (agrafes, vis, clous…) : d'après le NOM et les notes.
// Sert à la photo IA « emballage + échantillon du contenu » (scenes-openai.ts, CONTENTS_RULE) : quand le nom le dit,
// la consigne IMPOSE l'échantillon au lieu de laisser le modèle hésiter. Logique pure (testée).

/** Mots (singulier, sans accents) désignant de petits articles vendus par boîte / sachet. */
const SMALL_ITEMS = [
  "agrafe", "vis", "clou", "pointe", "cheville", "rivet", "foret", "meche", "lame", "pile", "fusible", "punaise",
  "embout", "boulon", "ecrou", "rondelle", "goupille", "piton", "crochet", "serre-cable", "colson", "recharge",
  "mine", "epingle", "trombone", "attache", "staple", "screw", "nail", "rivet", "blade", "battery", "fuse",
] as const;

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Mot reconnu (ex. « agrafe ») si le nom ou les notes désignent un lot de petits articles ; sinon null. */
export function smallItemsPack(name: string | undefined, notes?: string): string | null {
  const text = normalize(`${name ?? ""} ${notes ?? ""}`);
  for (const word of SMALL_ITEMS) {
    // Mot entier, singulier ou pluriel (« vis » invariable) : « visseuse », « lampe », « pointeau » ne comptent pas.
    if (new RegExp(`(^|[^a-z])${word.replace("-", "[- ]?")}(s|x)?([^a-z]|$)`).test(text)) return word;
  }
  return null;
}
