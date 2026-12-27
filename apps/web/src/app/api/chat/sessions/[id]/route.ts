import { prisma } from "@twiggy/db";
import { NextResponse } from "next/server";
import { requireServerWebSession } from "@/lib/server/auth";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireServerWebSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { id } = await context.params;
  const chatSession = await prisma.chatSession.findFirst({
    where: { id, userId: session.user.id },
    include: {
      messages: {
        orderBy: { createdAt: "asc" }
      }
    }
  });

  if (!chatSession) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({ session: chatSession });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireServerWebSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { id } = await context.params;
  await prisma.chatSession.deleteMany({
    where: { id, userId: session.user.id }
  });

  return NextResponse.json({ ok: true });
}
