import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { isDemoClientStage } from "@/lib/demo-stage";
import { requireAdmin } from "@/server/auth/dal";
import { getStoreSettings, toFormValues } from "@/server/settings/service";
import { PageHeader } from "../_components/page-header";
import { Settings as SettingsIcon } from "lucide-react";
import { AnnouncementsRow } from "./_components/announcements-row";
import { AiSettingsRow } from "./_components/ai-settings-card";
import { SettingsForm } from "./_components/settings-form";

export const metadata: Metadata = { title: "Paramètres" };

async function SettingsContent() {
  await requireAdmin(); // 1. vérification de la session, AVANT la lecture des données
  const settings = await getStoreSettings();
  return (
    <SettingsForm
      initial={toFormValues(settings)}
      logoKey={settings.logoKey}
      faviconKey={settings.faviconKey}
      heroImageKeys={settings.heroImageKeys}
      aiRow={<AiSettingsRow />}
      announcementsRow={<AnnouncementsRow />}
      demo={isDemoClientStage()}
    />
  );
}

function SettingsSkeleton() {
  return (
    <div className="grid gap-6" aria-hidden>
      <Skeleton className="h-[34rem] rounded-xl" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader icon={SettingsIcon} title="Paramètres" description="Informations du magasin et apparence du site." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}
