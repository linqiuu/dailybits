import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentSession, isAdminSession } from "@/lib/auth";
import { readEdition } from "@/lib/catalog/protocol";
import {
  getDigestDate,
  pushDigestToTarget,
  resolveDigestReceiver,
} from "@/lib/digest/delivery";
import type { DigestType, TargetType } from "@/types";
import { withSubscriptionManagement } from "@/lib/push/subscription-management";

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Only available in development" }, { status: 403 });
  }

  try {
    if (!isAdminSession(await getCurrentSession())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    const {
      digestType = "GITHUB_TRENDING",
      targetType = "USER",
      targetId,
    } = body as {
      digestType?: DigestType;
      targetType?: TargetType;
      targetId?: string;
    };

    const channel = typeof digestType === "string" && await prisma.digestChannel.findUnique({ where: { id: digestType } });
    if (!channel || !channel.active) return NextResponse.json({ error: "Invalid channel" }, { status: 400 });

    const subscription = targetId
      ? await prisma.digestSubscription.findUnique({
          where: {
            targetType_targetId_digestType: { targetType, targetId, digestType },
          },
        })
      : await prisma.digestSubscription.findFirst({
          where: { digestType, isActive: true },
        });

    if (!subscription?.isActive) {
      return NextResponse.json(
        { error: "Digest subscription not found" },
        { status: 404 },
      );
    }

    const timezone = process.env.SCHEDULER_TIMEZONE ?? "Asia/Shanghai";
    const now = new Date();
    const scheduleDate = getDigestDate(now, timezone);
    const digestDate = scheduleDate;
    const cache = await prisma.digestCache.findUnique({ where: { digestType_digestDate: { digestType, digestDate } } });
    const edition = readEdition(cache?.items, channel.repository);
    const items = edition?.pages;
    if (!edition || !items?.length) {
      return NextResponse.json(
        { error: "Digest content is temporarily unavailable; no published issue." },
        { status: 503 },
      );
    }
    const receiver = await resolveDigestReceiver(
      prisma,
      subscription.targetType as TargetType,
      subscription.targetId,
    );
    const success = await pushDigestToTarget(withSubscriptionManagement({
      receiver,
      title: edition.title,
      items,
      digestType,
      digestDate,
    }, subscription.targetType, subscription.targetId));

    if (!success) {
      return NextResponse.json({ error: "Digest push failed" }, { status: 500 });
    }

    return NextResponse.json({ success: true, items });
  } catch (error) {
    console.error("[POST /api/digest/trigger]", error);
    return NextResponse.json(
      { error: "Failed to trigger digest" },
      { status: 500 },
    );
  }
}
