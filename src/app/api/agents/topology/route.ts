import { NextResponse, connection } from "next/server";
import { getLiveTopologySnapshot } from "@/lib/ai/agentTelemetry";

export async function GET() {
  await connection();
  try {
    const topology = await getLiveTopologySnapshot();
    return NextResponse.json({ success: true, topology });
  } catch (error) {
    console.error("GET /api/agents/topology error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando topología de agentes" },
      { status: 500 }
    );
  }
}
