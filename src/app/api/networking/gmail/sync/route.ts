import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  GmailIntegrationError,
  syncGmailThreadsForLeads,
} from "@/lib/gmail/gmailClient";
import { syncGmailSchema } from "@/lib/networking/validation";

export async function POST(req: Request) {
  try {
    let body: unknown = {};
    const text = await req.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
    const parsed = syncGmailSchema.parse(body);
    const result = await syncGmailThreadsForLeads(parsed.leadId);

    const summary =
      result.repliesDetected > 0
        ? `Sincronizados ${result.syncedLeads} hilos · ${result.repliesDetected} respuestas nuevas detectadas`
        : result.updatedLeadIds.length > 0
        ? `Sincronizados ${result.syncedLeads} hilos · ${result.updatedLeadIds.length} tarjetas actualizadas`
        : `Sincronización completada (${result.syncedLeads} hilos revisados, sin novedades)`;

    return NextResponse.json({ success: true, result, summary });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message || "Parámetros inválidos" },
        { status: 400 }
      );
    }
    if (error instanceof GmailIntegrationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("POST /api/networking/gmail/sync error:", error);
    return NextResponse.json(
      { success: false, error: "Error sincronizando hilos de Gmail" },
      { status: 500 }
    );
  }
}
