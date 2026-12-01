import { NextResponse, connection } from "next/server";
import { z, ZodError } from "zod";
import {
  GmailIntegrationError,
  getGmailSupervisorState,
  markCompanyRepliesAsRead,
  syncGmailThreadsForCompanies,
  updateGmailSupervisorSettings,
} from "@/lib/gmail/gmailClient";

const patchSupervisorSchema = z.object({
  supervisorEnabled: z.boolean().optional(),
  supervisorIntervalSec: z.number().int().min(30).max(900).optional(),
  markReadCompanyId: z.string().trim().min(1).optional(),
  markReadEmailId: z.string().trim().min(1).optional(),
  markAllRead: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    const state = await getGmailSupervisorState();
    return NextResponse.json({ success: true, state });
  } catch (error) {
    console.error("GET /api/gmail/supervisor error:", error);
    return NextResponse.json(
      { success: false, error: "Error consultando estado del supervisor Gmail" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    let companyId: string | undefined;
    try {
      const text = await req.text();
      if (text.trim()) {
        const parsed = JSON.parse(text) as { companyId?: unknown };
        if (typeof parsed.companyId === "string" && parsed.companyId.trim()) {
          companyId = parsed.companyId.trim();
        }
      }
    } catch {
      // Optional JSON body
    }

    const result = await syncGmailThreadsForCompanies(companyId);
    const state = await getGmailSupervisorState();

    const summary =
      result.repliesDetected > 0
        ? `Detectadas ${result.repliesDetected} respuesta(s) nueva(s) en Gmail`
        : result.newMessagesLogged > 0
        ? `${result.newMessagesLogged} correo(s) nuevo(s) sincronizado(s)`
        : `Supervisor al día (${result.syncedCompanies} empresa(s) revisadas)`;

    return NextResponse.json({
      success: true,
      result,
      summary,
      state,
    });
  } catch (error) {
    if (error instanceof GmailIntegrationError) {
      return NextResponse.json(
        {
          success: false,
          connected: error.statusCode !== 401,
          error: error.message,
        },
        { status: error.statusCode }
      );
    }
    console.error("POST /api/gmail/supervisor error:", error);
    return NextResponse.json(
      { success: false, error: "Error ejecutando supervisión en Gmail" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = patchSupervisorSchema.parse(body);

    if (
      typeof parsed.supervisorEnabled === "boolean" ||
      typeof parsed.supervisorIntervalSec === "number"
    ) {
      await updateGmailSupervisorSettings({
        supervisorEnabled: parsed.supervisorEnabled,
        supervisorIntervalSec: parsed.supervisorIntervalSec,
      });
    }

    if (
      parsed.markReadCompanyId ||
      parsed.markReadEmailId ||
      parsed.markAllRead
    ) {
      await markCompanyRepliesAsRead({
        companyId: parsed.markReadCompanyId,
        emailId: parsed.markReadEmailId,
        markAll: parsed.markAllRead,
      });
    }

    const state = await getGmailSupervisorState();
    return NextResponse.json({ success: true, state });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Parámetros inválidos del supervisor",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/gmail/supervisor error:", error);
    return NextResponse.json(
      { success: false, error: "Error actualizando configuración del supervisor" },
      { status: 500 }
    );
  }
}
