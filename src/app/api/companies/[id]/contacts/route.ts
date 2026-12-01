import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  createContact,
  deleteContact,
  updateContact,
} from "@/lib/companies/companyService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const contact = await createContact(
      companyId,
      body as Parameters<typeof createContact>[1]
    );
    return NextResponse.json({ success: true, contact }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de contacto",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/companies/[id]/contacts error:", error);
    return NextResponse.json(
      { success: false, error: "Error añadiendo contacto" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const contact = await updateContact(
      companyId,
      body as Parameters<typeof updateContact>[1]
    );
    return NextResponse.json({ success: true, contact });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de contacto",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/companies/[id]/contacts error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error actualizando contacto",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const { searchParams } = new URL(req.url);
    const contactId = searchParams.get("contactId");
    if (!contactId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro contactId" },
        { status: 400 }
      );
    }
    await deleteContact(companyId, contactId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/companies/[id]/contacts error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error eliminando contacto",
      },
      { status: 400 }
    );
  }
}
