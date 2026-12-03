import { Suspense } from "react";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

interface StudioPageProps {
  params: Promise<{ blockId: string }>;
  searchParams: Promise<{ asset?: string; shareToken?: string }>;
}

async function StudioBlockContent({ params, searchParams }: StudioPageProps) {
  const { blockId } = await params;
  const { asset, shareToken } = await searchParams;

  return (
    <StudioWorkspace
      key={blockId}
      blockId={blockId}
      initialAssetId={asset ?? null}
      shareToken={shareToken ?? null}
    />
  );
}

export default function StudioBlockPage({
  params,
  searchParams,
}: StudioPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#07050c] text-[#e7e0ec] flex items-center justify-center gap-3">
          <span className="material-symbols-outlined text-[24px] text-[#d7bdec] animate-spin">
            autorenew
          </span>
          <span className="stitch-headline-sm uppercase">
            Cargando Chron_0V4 Dark-Fantasy Studio...
          </span>
        </div>
      }
    >
      <StudioBlockContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
