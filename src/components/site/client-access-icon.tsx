// Pictogramme « Accès client » : silhouette (contour fin, comme les icônes lucide du site) + petite bulle de
// discussion — l'accès client passe par la conversation avec le magasin. Couleur : currentColor.
export function ClientAccessIcon({ className, strokeWidth = 1.75 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-icon="client-access"
    >
      {/* Silhouette */}
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20.5c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6" />
      {/* Bulle de discussion */}
      <path d="M15.5 3.5h5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-2.5l-2.5 2v-2a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5Z" />
    </svg>
  );
}
