import { NextResponse } from "next/server";
import { prisma } from "../prisma";
import { dateKey } from "../time";
import { readEdition } from "./protocol";

export async function parseChannel(value: unknown) {
  if (typeof value === "string" && value.length <= 64 &&
    (await prisma.digestChannel.findUnique({ where: { id: value } }))?.active) return value;
  return NextResponse.json({ error: "该资讯栏目不存在或已停刊" }, { status: 400 });
}

export async function listChannels(includeContent: boolean, subscriptions: { digestType: string }[] = []) {
  const today = dateKey(new Date(), "Asia/Shanghai");
  const [channels, caches, state] = await Promise.all([
    prisma.digestChannel.findMany({ orderBy: { position: "asc" } }),
    includeContent ? prisma.digestCache.findMany({ where: { digestDate: today } }) : [],
    prisma.schedulerState.findUnique({ where: { id: "github-catalog" } }),
  ]);
  const byId = new Map(caches.map(c => [c.digestType, c]));
  const active = channels.filter(c => c.active).map(c => {
    const edition = readEdition(byId.get(c.id)?.items, c.repository);
    return { type: c.id, title: c.title, description: c.description,
      pages: edition?.pages ?? null, retired: false };
  });
  for (const { digestType } of subscriptions) {
    if (active.some(c => c.type === digestType)) continue;
    active.push({ type: digestType, title: channels.find(c => c.id === digestType)?.title ?? digestType,
      description: "栏目已停刊", pages: null, retired: true });
  }
  return { channels: active, today, syncFailed: !!state?.lastErrorCode, workingDays: process.env.SKIP_NON_WORKING_DAYS !== "false" };
}
