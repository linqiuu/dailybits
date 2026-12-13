import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { dateKey } from "../time";
import { fetchCatalog, repositoryName, syncInterval, type Snapshot } from "./github";
import { readEdition } from "./protocol";

const sourcePrefix = "github-catalog:";
export const syncId = "github-catalog";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function installSnapshot(tx: Prisma.TransactionClient, snapshot: Snapshot) {
  const { repository, commit, date, questions, knowledge, digests } = snapshot;
  const externalSource = sourcePrefix + repository;
  // No login identifiers: web authors never own, adopt or edit a mirror.
  const creatorId = externalSource;
  await tx.user.upsert({ where: { id: creatorId }, create: { id: creatorId, name: "GitHub · " + repository }, update: {} });
  const metadata = (entry: { id: string; title: string; description: string }) => {
    const fields = { title: entry.title, description: entry.description, visibility: "PUBLIC" as const };
    const identity = { externalSource, externalSlug: entry.id };
    return {
      where: { externalSource_externalSlug: identity },
      create: { ...identity, ...fields, creatorId }, update: fields,
    };
  };
  // Archive missing channels without cascading deletes into subscriptions or answers.
  const retired = (ids: string[]) => ({
    externalSource: { startsWith: sourcePrefix }, visibility: "PUBLIC" as const,
    OR: [{ externalSource: { not: externalSource } }, { externalSlug: { notIn: ids } }],
  });
  await tx.questionBank.updateMany({ where: retired(questions.map(q => q.id)), data: { visibility: "PRIVATE" } });
  await tx.knowledgeBank.updateMany({ where: retired(knowledge.map(k => k.id)), data: { visibility: "PRIVATE" } });
  for (const entry of questions) {
    const bank = await tx.questionBank.upsert(metadata(entry));
    const existing = await tx.question.findMany({ where: { bankId: bank.id },
      select: { id: true, externalIdentityHash: true, externalContentHash: true } });
    const byId = new Map(existing.map(row => [row.externalIdentityHash, row]));
    const insert: Prisma.QuestionCreateManyInput[] = [];
    for (const { id, ...fields } of entry.items) {
      const externalIdentityHash = hash(id);
      const row = byId.get(externalIdentityHash);
      const data = { ...fields, externalContentHash: hash(fields) };
      if (!row) insert.push({ ...data, bankId: bank.id, externalIdentityHash, source: "LOCAL_SYNC",
        status: "PUBLISHED", createdAt: new Date(Date.now() + insert.length) });
      else if (row.externalContentHash !== data.externalContentHash) {
        await tx.question.update({ where: { id: row.id }, data });
      }
    }
    if (insert.length) await tx.question.createMany({ data: insert });
  }
  for (const entry of knowledge) {
    const bank = await tx.knowledgeBank.upsert(metadata(entry));
    const existing = await tx.knowledgePoint.findMany({ where: { bankId: bank.id },
      select: { id: true, externalIdentityHash: true, externalContentHash: true, orderIndex: true } });
    const byId = new Map(existing.map(row => [row.externalIdentityHash, row]));
    const insert: Prisma.KnowledgePointCreateManyInput[] = [];
    let index = existing.reduce((n, p) => Math.max(n, p.orderIndex + 1), 0);
    for (const { id, content } of entry.items) {
      const externalIdentityHash = hash(id);
      const row = byId.get(externalIdentityHash);
      const data = { content, externalContentHash: hash(content) };
      if (!row) insert.push({ ...data, bankId: bank.id, externalIdentityHash, orderIndex: index++ });
      else if (row.externalContentHash !== data.externalContentHash) {
        await tx.knowledgePoint.update({ where: { id: row.id }, data });
      }
    }
    if (insert.length) await tx.knowledgePoint.createMany({ data: insert });
  }
  await tx.digestChannel.updateMany({ where: { active: true, id: { notIn: digests.map(d => d.id) } }, data: { active: false } });
  for (const [position, { id, title, description, pages }] of digests.entries()) {
    const data = { title, description, position, repository, active: true };
    await tx.digestChannel.upsert({ where: { id }, create: { id, ...data }, update: data });
    if (!pages) continue;
    const key = { digestType: id, digestDate: date };
    const where = { digestType_digestDate: key };
    const cached = await tx.digestCache.findUnique({ where });
    if (readEdition(cached?.items, repository)) continue;
    const items = { kind: "github-v1", repository, commit, title, pages };
    await tx.digestCache.upsert({ where, create: { ...key, items }, update: { items, fetchedAt: new Date() } });
  }
}

export async function syncCatalog(db: PrismaClient, now = new Date()) {
  const repository = repositoryName();
  const interval = syncInterval();
  const id = syncId;
  const state = await db.schedulerState.upsert({
    where: { id }, create: { id, lastTickAt: new Date(0) }, update: {},
  });
  if (+now - +state.lastTickAt < interval) return;
  const claim = await db.schedulerState.updateMany({
    where: { id, lastTickAt: state.lastTickAt }, data: { lastTickAt: now },
  });
  if (!claim.count) return;
  try {
    const snapshot = await fetchCatalog(repository, dateKey(now, "Asia/Shanghai"), state.cursor);
    await db.$transaction(async tx => {
      // Fence slow downloads: only the current claimant may install a snapshot.
      const locked = await tx.schedulerState.updateMany({
        where: { id, lastTickAt: now }, data: { lastErrorCode: null, cursor: snapshot?.cursor },
      });
      if (locked.count && snapshot) await installSnapshot(tx, snapshot);
    }, { timeout: 60000 });
  } catch (error) {
    const lastErrorCode = error instanceof Error && /^CONTENT_HTTP_\d{3}$/.test(error.message)
      ? error.message : "CATALOG_SYNC_FAILED";
    await db.schedulerState.updateMany({ where: { id, lastTickAt: now }, data: { lastErrorCode } });
    throw new Error(lastErrorCode);
  }
}
