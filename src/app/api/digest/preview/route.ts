import { NextRequest, NextResponse } from "next/server";
import { canAccessBank, getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readEdition } from "@/lib/catalog/protocol";
import { buildMessagingCardRequest } from "@/lib/push/adapter";
import { withSubscriptionManagement } from "@/lib/push/subscription-management";
import { dateKey } from "@/lib/time";

export async function GET(request: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const kind = request.nextUrl.searchParams.get("kind") || "AI_NEWS";
    const receiver = session.user.uid || "preview";
    if (kind === "KNOWLEDGE") {
      const banks = await prisma.knowledgeBank.findMany({ where: { OR: [{ visibility: "PUBLIC" }, { creatorId: session.user.id }, { visibility: "PARTIAL", visibleDepartments: { hasSome: session.user.departmentIds } }] }, select: { id: true, title: true }, orderBy: { updatedAt: "desc" } });
      const bankId = request.nextUrl.searchParams.get("bankId") || banks[0]?.id;
      if (!bankId) return NextResponse.json({ pages: [], banks });
      const bank = await prisma.knowledgeBank.findUnique({ where: { id: bankId }, include: { points: { orderBy: { orderIndex: "asc" }, take: 1 } } });
      if (!bank || !canAccessBank(bank, session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const point = bank.points[0];
      const card = point ? buildMessagingCardRequest(withSubscriptionManagement({ receiver, title: bank.title, items: [point.content], knowledgeBankId: bank.id, knowledgePointId: point.id }, "USER", session.user.id)) : null;
      return NextResponse.json({ banks, selectedBankId: bank.id, title: card?.title ?? bank.title, pages: card ? [card.content] : [], fetchedAt: point?.updatedAt ?? null });
    }
    const channel = await prisma.digestChannel.findUnique({ where: { id: kind } });
    if (!channel?.active) return NextResponse.json({ error: "Invalid preview type" }, { status: 400 });
    const today = dateKey(new Date(), "Asia/Shanghai");
    const digestDate = request.nextUrl.searchParams.get("date") || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(digestDate) || digestDate > today) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    const cache = await prisma.digestCache.findUnique({ where: { digestType_digestDate: { digestType: kind, digestDate } } });
    const edition = readEdition(cache?.items, channel.repository);
    const items = edition?.pages;
    const title = edition?.title ?? channel.title;
    const card = items?.length ? buildMessagingCardRequest(withSubscriptionManagement({ receiver, title, items, digestType: kind, digestDate }, "USER", session.user.id)) : null;
    return NextResponse.json({ title: card?.title ?? title, empty: !!edition && !items?.length, digestDate, pages: card?.content ?? [], fetchedAt: edition ? cache?.fetchedAt : null });
  } catch {
    return NextResponse.json({ error: "Preview temporarily unavailable" }, { status: 503 });
  }
}
