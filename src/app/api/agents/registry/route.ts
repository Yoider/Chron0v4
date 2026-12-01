import { NextResponse, connection } from "next/server";
import { AGENT_LIST } from "@/lib/ai/agentRegistry";

export async function GET() {
  await connection();
  return NextResponse.json({
    success: true,
    agents: AGENT_LIST,
  });
}
