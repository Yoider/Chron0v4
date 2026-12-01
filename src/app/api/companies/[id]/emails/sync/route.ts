import { NextResponse } from "next/server";
import {
  GmailIntegrationError,
  syncGmailThreadsForCompanies,
} from "@/lib/gmail/gmailClient";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const targetCompanyId = id === "all" ? undefined : id;
    const result = await syncGmailThreadsForCompanies(targetCompanyId);

    const summary =
      result.repliesDetected > 0
        ? `Sincronizadas ${result.syncedCompanies} empresa(s) · ${result.repliesDetected} respuesta(s) detectada(s)`
        : result.newMessagesLogged > 0
        ? `Sincronizadas ${result.syncedCompanies} empresa(s) · ${result.newMessagesLogged} correo(s) registrados`
        : `Sincronización completada (${result.syncedCompanies} empresas revisadas, sin novedades)`;

    return NextResponse.json({
      success: true,
      result,
      summary,
      newReplies: result.newReplies,
      unreadRepliesCount: result.unreadRepliesCount,
    });
  } catch (error) {
    if (error instanceof GmailIntegrationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("POST /api/companies/[id]/emails/sync error:", error);
    return NextResponse.json(
      { success: false, error: "Error sincronizando hilos Gmail" },
      { status: 500 }
    );
  }
}
