# Interface d'administration

Composants : **shadcn/ui** (style `radix-nova`, base Radix, icônes Lucide, police Geist).
Les composants sont copiés dans `src/components/ui/` : ils font partie du projet et peuvent être modifiés.

```bash
npx shadcn@4.23.0 add <composant>   # ajouter un composant (ex. table, dialog, select)
```

## Structure

```
src/app/admin/
├── layout.tsx                  métadonnées (noindex) communes à tout /admin
├── login/                      page de connexion (hors menu)
└── (protected)/                groupe de routes : n'apparaît pas dans l'URL
    ├── layout.tsx              menu latéral (≥ 1024 px) / barre + menu ☰ (mobile)
    ├── page.tsx                /admin — tableau de bord
    ├── produits/ categories/ whatsapp/ statistiques/ parametres/
    └── _components/            composants propres à l'admin (exclus du routage)
        ├── nav-items.ts        ⇐ entrées du menu (source unique)
        ├── admin-nav.tsx       liens + lien actif (aria-current)
        ├── mobile-nav.tsx      panneau latéral mobile
        ├── admin-user-menu.tsx utilisateur connecté + déconnexion
        └── page-header.tsx     titre / description / actions d'une page
```

## Ajouter une page admin

```tsx
// src/app/admin/(protected)/exemple/page.tsx
import { Suspense } from "react";
import { requireAdmin } from "@/server/auth/dal";
import { PageHeader } from "../_components/page-header";

async function Content() {
  await requireAdmin();          // 1. TOUJOURS en premier
  // 2. lire les données ici
  return <div>…</div>;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Exemple" description="…" />
      <Suspense fallback={<p>Chargement…</p>}>   {/* 3. obligatoire (Cache Components) */}
        <Content />
      </Suspense>
    </>
  );
}
```

Pour l'ajouter au menu : une ligne dans `_components/nav-items.ts`.

## Règles Cache Components à retenir

- Tout ce qui lit la requête doit être dans un `<Suspense>` : `cookies()`, `searchParams`, `params`
  (pages `[id]`) **et `usePathname()` côté client** (le menu admin est enveloppé pour cette raison).
- Formulaires à champs contrôlés : `onSubmit={submitWithoutReset(formAction)}` (voir `docs/settings.md`).

## Modèles d'interface

- **Fenêtre modale** (`components/ui/dialog.tsx`) : édition ponctuelle (catégorie, numéro WhatsApp, sections des
  Paramètres). Centrée, compacte, bouton × libellé « Fermer » pour les lecteurs d'écran.
- **Cartes + fenêtre d'édition** (Paramètres, `parametres/_components/settings-row.tsx`) : une carte par réglage
  avec un résumé et un bouton d'action ; la fenêtre ne contient que les champs de ce réglage. À réutiliser pour
  toute page de configuration (voir `docs/settings.md`).
- **Panneau latéral** (`components/ui/sheet.tsx`) : menu mobile uniquement.

## Thème

Les couleurs sont des variables CSS dans `src/app/globals.css` (`--primary`, `--muted`, `--sidebar`…).
Utiliser les classes du thème (`bg-primary`, `text-muted-foreground`, `border`…) plutôt que des
couleurs fixes. La couleur principale du **site public** se règle dans Paramètres › Identité (variable
`--brand`) ; l'administration garde son thème neutre clair.

La police Geist est déclarée dans `src/app/layout.tsx` sous la variable `--font-sans`
(nom attendu par le thème shadcn).

## Erreurs inattendues

`error.tsx` dans `src/app/admin/(protected)/` et `src/app/(site)/` : message clair + bouton « Réessayer »
(`src/components/error-state.tsx`), le menu / l'en-tête restent affichés. Le détail technique n'est jamais
montré ; le code « digest » permet de retrouver l'erreur dans les journaux du serveur.
