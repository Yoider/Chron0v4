import { NextResponse } from "next/server";
import {
  disconnectGmailAccount,
  getGmailConnectionStatus,
} from "@/lib/gmail/gmailClient";

export async function GET() {
  try {
    const gmail = await getGmailConnectionStatus();
    return NextResponse.json({ success: true, gmail });
  } catch (error) {
    console.error("GET /api/networking/gmail/status error:", error);
    return NextResponse.json(
      { success: false, error: "Error consultando estado de Gmail" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    await disconnectGmailAccount();
    const gmail = await getGmailConnectionStatus();
    return NextResponse.json({ success: true, gmail });
  } catch (error) {
    console.error("DELETE /api/networking/gmail/status error:", error);
    return NextResponse.json(
      { success: false, error: "Error desconectando Gmail" },
      { status: 500 }
    );
  }
}
