import React, { Suspense } from "react";
import { connection } from "next/server";
import { SharedClientPortal } from "@/components/clients/SharedClientPortal";

interface SharePageProps {
  params: Promise<{ token: string }>;
}

async function SharePageInner({ params }: SharePageProps) {
  await connection();
  const { token } = await params;
  return <SharedClientPortal token={token} />;
}

export default function SharePage({ params }: SharePageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0912] text-purple-200 flex items-center justify-center font-mono text-xs">
          Cargando portal...
        </div>
      }
    >
      <SharePageInner params={params} />
    </Suspense>
  );
}
