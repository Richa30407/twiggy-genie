import { prisma } from "@twiggy/db";
import { NextResponse } from "next/server";
import { requireServerWebSession } from "@/lib/server/auth";

export async function GET() {
  const session = await requireServerWebSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const sessions = await prisma.chatSession.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    take: 30,
    select: {
      id: true,
      title: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: true } }
    }
  });

  return NextResponse.json({ sessions });
}

export async function POST() {
  const session = await requireServerWebSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const created = await prisma.chatSession.create({
    data: {
      userId: session.user.id,
      title: "New order"
    }
  });

  return NextResponse.json({ session: created }, { status: 201 });
}
