import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  GmailIntegrationError,
  sendGmailForLead,
} from "@/lib/gmail/gmailClient";
import { sendGmailLeadSchema } from "@/lib/networking/validation";

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = sendGmailLeadSchema.parse(body);
    const sent = await sendGmailForLead(parsed);

    return NextResponse.json({
      success: true,
      lead: sent.lead,
      messageId: sent.messageId,
      threadId: sent.threadId,
      summary: `Correo enviado desde ${sent.fromEmail} a ${sent.lead.email}`,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos para enviar correo",
        },
        { status: 400 }
      );
    }
    if (error instanceof GmailIntegrationError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("POST /api/networking/gmail/send error:", error);
    return NextResponse.json(
      { success: false, error: "Error inesperado enviando correo por Gmail" },
      { status: 500 }
    );
  }
}
