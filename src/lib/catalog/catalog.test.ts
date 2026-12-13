import test from "node:test";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import { dateKey } from "../time";
import { fetchCatalog } from "./github";
import { catalogSchema, parseEdition, questionsSchema, readEdition } from "./protocol";
import { installSnapshot } from "./sync";
import { claimJob } from "../push/jobs";

const date = dateKey(new Date(), "Asia/Shanghai");
const entry = { id: "ENGINEERING", title: "研发观察", description: "" };
const article = { id: "one", title: "标题", summary: "摘要", url: "https://example.org/1" };
const issue = { channel: entry.id, date, status: "published", items: [article] };
const catalog = { schemaVersion: 1, questions: [], knowledge: [], digests: [entry] };
const question = { id: "q1", content: "Q", options: ["a", "b", "c", "d"], correctAnswer: "B" as const, explanation: "E" };

test("catalog: only stable IDs, valid choices and unambiguous channels", () => {
  for (const id of ["../file", "KNOWLEDGE", "constructor"]) {
    assert.throws(() => catalogSchema.parse({ ...catalog, digests: [{ ...entry, id }] }));
  }
  assert.throws(() => catalogSchema.parse({ ...catalog, digests: [entry, entry] }));
  assert.throws(() => questionsSchema.parse([question, question]));
  assert.throws(() => questionsSchema.parse([{ ...question, correctAnswer: "E" }]));
});

test("catalog: reject old, mislabeled, unsafe or duplicate articles; freeze three per page", () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ ...article, id: String(i), url: article.url + i }));
  const pages = parseEdition({ ...issue, items }, entry.id, date);
  assert.equal(pages.length, 4);
  assert.match(pages[1], /4\. /);
  assert.deepEqual(parseEdition({ ...issue, status: "empty", items: [] }, entry.id, date), []);
  for (const invalid of [{ date: "2001-01-01" }, { channel: "OTHER" }, { items: [] },
    { items: [article, article] }, { items: [{ ...article, url: "javascript:alert(1)" }] },
    { status: "empty" }, { items: [...items, article] }]) {
    assert.throws(() => parseEdition({ ...issue, ...invalid }, entry.id, date));
  }
  assert.equal(readEdition({ kind: "aihot-only-v1", pages }), null);
});

test("catalog: pin revision, no content fallback, skip unchanged day, retry on new date", async () => {
  const sha = "a".repeat(40);
  const urls: string[] = [];
  const fetchJson = async (url: string) => {
    urls.push(url);
    if (url.endsWith("/commits/main")) return { sha };
    assert.ok(url.includes("/" + sha + "/"));
    return url.endsWith("/catalog.json") ? catalog : null;
  };
  const snapshot = await fetchCatalog("owner/content", date, null, fetchJson);
  assert.equal(snapshot?.digests[0].pages, null);
  assert.equal(urls.length, 3);
  assert.equal(await fetchCatalog("owner/content", date, snapshot?.cursor, fetchJson), null);
  assert.equal(urls.length, 4);
  assert.ok(await fetchCatalog("owner/content", "2001-01-01", snapshot?.cursor, fetchJson));
});

const url = process.env.CATALOG_TEST_DATABASE_URL;
test("catalog PG: mirror isolation, updates, waiting, frozen edition and archival", { skip: !url }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const rollback = new Error("rollback-test");
  const now = new Date();
  try {
    await assert.rejects(db.$transaction(async tx => {
      const repository = "example/catalog";
      const snapshot = { cursor: "rev", repository, date, commit: "a".repeat(40),
        questions: [{ ...entry, items: [question] }],
        knowledge: [{ ...entry, items: [{ id: "k1", content: "K" }] }],
        digests: [{ ...entry, pages: null }] };
      const owner = await tx.user.create({ data: { name: "Test owner" } });
      const local = await tx.questionBank.create({ data: { creatorId: owner.id, title: entry.title } });
      await installSnapshot(tx, snapshot);
      const bank = await tx.questionBank.findFirstOrThrow({ where: { externalSource: "github-catalog:" + repository } });
      assert.notEqual(local.id, bank.id);
      const first = await tx.question.findFirstOrThrow({ where: { bankId: bank.id } });
      const sub = await tx.digestSubscription.create({ data: { targetId: owner.id, digestType: entry.id } });
      const job = await tx.deliveryJob.create({ data: { targetId: owner.id, targetType: "USER", subscriptionId: sub.id,
        dedupeKey: sub.id, scheduleDate: date, pushTime: "09:00", scheduledAt: now, expiresAt: new Date(+now + 60000),
        nextAttemptAt: now, kind: "DIGEST" } });
      assert.equal(await claimJob(tx as PrismaClient, now, "DIGEST"), null);
      snapshot.questions[0].items[0] = { ...question, content: "Updated" };
      await installSnapshot(tx, { ...snapshot, digests: [{ ...entry, pages: ["first"] }] });
      await installSnapshot(tx, { ...snapshot, digests: [{ ...entry, pages: ["second"] }] });
      assert.equal((await claimJob(tx as PrismaClient, now, "DIGEST"))?.id, job.id);
      const cached = await tx.digestCache.findFirstOrThrow({ where: { digestType: entry.id, digestDate: date } });
      assert.deepEqual(readEdition(cached.items)?.pages, ["first"]);
      assert.equal(await tx.question.count({ where: { bankId: bank.id } }), 1);
      assert.equal((await tx.question.findUniqueOrThrow({ where: { id: first.id } })).content, "Updated");
      assert.equal(await tx.knowledgePoint.count({ where: { bank: { externalSource: bank.externalSource } } }), 1);
      await installSnapshot(tx, { ...snapshot, questions: [], knowledge: [], digests: [] });
      assert.equal((await tx.questionBank.findUniqueOrThrow({ where: { id: bank.id } })).visibility, "PRIVATE");
      assert.equal((await tx.questionBank.findUniqueOrThrow({ where: { id: local.id } })).externalSource, null);
      assert.equal((await tx.digestChannel.findUniqueOrThrow({ where: { id: entry.id } })).active, false);
      throw rollback;
    }, { timeout: 20000 }), error => {
      if (error !== rollback) throw error;
      return true;
    });
  } finally {
    await db.$disconnect();
  }
});
