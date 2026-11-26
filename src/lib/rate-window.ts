// Limiteur « N événements par fenêtre glissante » en mémoire (une instance de serveur). Logique pure, testée.
export function createRateWindow({ max, windowMs, maxKeys = 10_000 }: { max: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, number[]>();
  /** true = limite atteinte (l'événement n'est PAS compté) ; false = accepté et compté. */
  return function limited(key: string, now = Date.now()): boolean {
    const kept = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (kept.length >= max) {
      hits.set(key, kept);
      return true;
    }
    kept.push(now);
    hits.set(key, kept);
    if (hits.size > maxKeys) hits.clear(); // garde-fou mémoire
    return false;
  };
}
