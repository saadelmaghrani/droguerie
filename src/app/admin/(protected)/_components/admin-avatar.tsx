// Avatar du compte admin : photo de profil si elle existe, sinon initiales du nom (repli).
// Utilisé en bas du menu (barre latérale et menu mobile) et dans « Mon compte ».
import { mediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "A"
  );
}

export function AdminAvatar({ name, avatarKey, className }: { name: string; avatarKey: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground",
        className,
      )}
      aria-hidden
    >
      {avatarKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- carré déjà redimensionné (128 / 256 px)
        <img src={mediaUrl(avatarKey, 256)} alt="" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </span>
  );
}
