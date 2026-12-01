import { NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import {
  createClientWithInitialData,
  getClientDetail,
  getClientsSummaryMetrics,
  listClients,
} from "@/lib/clients/clientService";
import type { ClientStatus } from "@/types";

export async function GET(req: Request) {
  await connection();
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") as ClientStatus | null) || undefined;
    const q = searchParams.get("q") || undefined;

    const [clients, summary] = await Promise.all([
      listClients({ status, q }, user),
      getClientsSummaryMetrics(user),
    ]);
    return NextResponse.json({ success: true, clients, summary });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("GET /api/clients error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando clientes" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    if (user.role === "VIEWER") {
      return NextResponse.json(
        { success: false, error: "Tu cuenta es de solo lectura" },
        { status: 403 }
      );
    }

    const body: unknown = await req.json();
    const created = await createClientWithInitialData(
      body as Parameters<typeof createClientWithInitialData>[0],
      user.id
    );
    const [client, summary] = await Promise.all([
      getClientDetail(created.id, user),
      getClientsSummaryMetrics(user),
    ]);

    return NextResponse.json({ success: true, client, summary }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al crear cliente",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/clients error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando cliente" },
      { status: 500 }
    );
  }
}
