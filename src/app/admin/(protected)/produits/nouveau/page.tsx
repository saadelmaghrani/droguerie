import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { isDemoClientStage } from "@/lib/demo-stage";
import { aiWebSearchEnabled, isAiConfigured, isAiFeatureEnabled } from "@/server/ai/client";
import { requireAdmin } from "@/server/auth/dal";
import { listCategoryOptions } from "@/server/products/service";
import { PageHeader } from "../../_components/page-header";
import { Package as PackageIcon } from "lucide-react";
import { NewProductForm } from "../_components/new-product-form";

export const metadata: Metadata = { title: "Nouveau produit" };

async function NewProductContent() {
  await requireAdmin();
  const categories = await listCategoryOptions();
  // Toujours un formulaire vierge (voir new-product-form.tsx) ; l'édition utilise ProductForm directement.
  return <NewProductForm categories={categories} aiEnabled={await isAiFeatureEnabled()} aiConfigured={await isAiConfigured()} aiWebSearch={aiWebSearchEnabled()} demo={isDemoClientStage()} />;
}

export default function NewProductPage() {
  return (
    <>
      <PageHeader icon={PackageIcon} title="Nouveau produit" description="Publié dès sa création (photo principale obligatoire). « Brouillon » pour le préparer sans le montrer." />
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-xl" />}>
        <NewProductContent />
      </Suspense>
    </>
  );
}
