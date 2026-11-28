// Page de remerciement après une commande directe : /commande/merci?n=<numéro de demande>.
// Aucune donnée personnelle ici (ni dans l'adresse) : seulement le numéro de demande. Pas d'indexation.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CircleCheck } from "lucide-react";
import { isDemoClientStage } from "@/lib/demo-stage";

type SearchParams = Promise<{ n?: string | string[] }>;

export const metadata: Metadata = { title: "Demande reçue", robots: { index: false, follow: false } };

async function Message({ searchParams }: { searchParams: SearchParams }) {
  const { n } = await searchParams;
  const number = typeof n === "string" && /^\d{1,9}$/.test(n) ? n : null;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Merci, votre demande est bien reçue !</h1>
      {number && (
        <p className="text-lg text-slate-700">
          Demande n° <strong className="tabular-nums">{number}</strong>
        </p>
      )}
    </>
  );
}

export default function ThankYouPage({ searchParams }: { searchParams: SearchParams }) {
  if (isDemoClientStage()) notFound(); // mode présentation client : commande directe indisponible
  return (
    <div className="mx-auto grid w-full max-w-xl justify-items-center gap-4 px-4 py-16 text-center sm:py-24">
      <CircleCheck className="size-14 text-emerald-600" aria-hidden />
      <Suspense fallback={<h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Merci, votre demande est bien reçue !</h1>}>
        <Message searchParams={searchParams} />
      </Suspense>
      <p className="text-slate-600">
        Nous vous appelons très prochainement au numéro indiqué pour confirmer le prix, la disponibilité et la livraison.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Link
          href="/produits"
          className="inline-flex h-11 items-center rounded-full bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-foreground)] shadow-sm hover:opacity-90"
        >
          Continuer mes achats
        </Link>
        <Link href="/" className="inline-flex h-11 items-center rounded-full px-5 text-sm font-medium text-slate-900 ring-1 ring-slate-300 hover:ring-slate-400">
          Retour à l&apos;accueil
        </Link>
      </div>
    </div>
  );
}
