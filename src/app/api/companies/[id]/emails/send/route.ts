import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { sendCompanyEmailSchema } from "@/lib/companies/validation";
import {
  GmailIntegrationError,
  sendGmailForCompanyEmail,
} from "@/lib/gmail/gmailClient";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** Manual UI-only endpoint to dispatch an email via Gmail API after explicit user confirmation. */
export async function POST(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const parsed = sendCompanyEmailSchema.parse(body);

    const sent = await sendGmailForCompanyEmail({
      companyId,
      emailId: parsed.emailId,
      contactId: parsed.contactId,
      toEmail: parsed.toEmail,
      subject: parsed.subject,
      body: parsed.body,
      threadId: parsed.threadId,
      inReplyTo: parsed.inReplyTo,
    });

    return NextResponse.json({
      success: true,
      email: sent.email,
      company: sent.company,
      contextNode: sent.contextNode,
      messageId: sent.messageId,
      threadId: sent.threadId,
      summary: `Correo enviado desde ${sent.fromEmail} a ${sent.email.toEmail}`,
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
    console.error("POST /api/companies/[id]/emails/send error:", error);
    return NextResponse.json(
      { success: false, error: "Error inesperado enviando correo por Gmail" },
      { status: 500 }
    );
  }
}
