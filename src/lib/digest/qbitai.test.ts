import assert from "node:assert/strict";
import test from "node:test";
import { fetchAiNewsDigest } from "./sources";
import { getDigestItemsForDate, parseCachedItems } from "./delivery";
import { qbitaiWindow, selectQbitaiPosts, shortNewsText } from "./qbitai";
import { enqueueDueJobs } from "../push/jobs";

const day = "2026-11-23"; // Monday
const post = (id: number, title: string, date_gmt = "2026-11-22T12:00:00") => ({
  date_gmt, title: { rendered: title }, link: "https://www.qbitai.com/" + id,
  content: { rendered: "<p>作者 发自 凹非寺 量子位 | 公众号 QbitAI</p><p>研究团队公开了机器人在仿真评测中的测试结果。</p>" },
});

test("Qbitai: one fixed Shanghai edition, no previous-weekend catch-up or source substitution", async t => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-23T02:00:00Z"));
  const env = { ...process.env };
  process.env.AI_NEWS_PROVIDER = "qbitai";
  process.env.QBITAI_CUTOFF_TIME = "09:30";
  delete process.env.LLM_API_KEY;
  try {
    const window = qbitaiWindow(day);
    assert.equal(window.after, "2026-11-22T09:30:00");
    assert.equal(window.before, "2026-11-23T09:30:00");
    assert.equal(+window.end - +window.start, 86400000);
    const rows = [
      post(1, "世界模型开源", "2026-11-22T01:30:00"),
      post(2, "机器人发布", "2026-11-23T01:30:00"),
      post(3, "AI 活动预告"), post(4, "世界模型：开源"), post(4, "世界模型：开源"),
      post(5, "更早新闻", "2026-11-22T01:29:59"),
    ];
    assert.equal(selectQbitaiPosts(rows, window, 12).length, 1);
    assert.ok(shortNewsText("很长的摘要".repeat(50)).length <= 120);
    let count = 0;
    const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      assert.equal(url.host, "www.qbitai.com");
      assert.equal(url.searchParams.get("after"), window.after);
      assert.equal(url.searchParams.get("before"), window.before);
      count++;
      const page = Number(url.searchParams.get("page"));
      return Response.json(page === 1 ? rows : [post(8, "端侧模型实测")], { headers: { "X-WP-TotalPages": "2" } });
    });
    const pages = await fetchAiNewsDigest(12, { digestDate: day });
    assert.equal(count, 2);
    assert.equal(pages.length, 1);
    assert.match(pages[0], /端侧模型实测/);
    assert.doesNotMatch(pages[0], /公众号|活动预告|更早新闻/);
    assert.equal(parseCachedItems({ kind: "aihot-only-v1:daily", pages }, "AI_NEWS"), null);
    assert.deepEqual(parseCachedItems({ kind: "qbitai-24h-v1:09:30", pages }, "AI_NEWS"), pages);
    fetch.mock.mockImplementation(async () => { count++; return Response.json([]); });
    let stored: unknown = null;
    const db = { digestCache: {
      findUnique: async () => ({ items: stored }),
      upsert: async ({ update }: { update: { items: unknown } }) => { stored = update.items; },
    } };
    await assert.rejects(getDigestItemsForDate(db as never, "AI_NEWS", day, { signalEmptyEdition: true }), /EMPTY_NEWS_EDITION/);
    assert.deepEqual(await getDigestItemsForDate(db as never, "AI_NEWS", day), []);
    assert.equal(count, 3);
    await assert.rejects(fetchAiNewsDigest(12, { digestDate: "2099-01-01" }), /WINDOW_NOT_CLOSED/);
    assert.equal(count, 3);
    fetch.mock.mockImplementation(async () => { count++; return new Response("", { status: 403 }); });
    await assert.rejects(fetchAiNewsDigest(12, { digestDate: day }), /403/);
    assert.equal(count, 4);
    process.env.LLM_API_KEY = "test-only";
    process.env.LLM_API_BASE_URL = "https://llm.test/v1";
    fetch.mock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname === "www.qbitai.com") return Response.json([rows[0]]);
      assert.equal(url.hostname, "llm.test");
      return Response.json({ choices: [{ message: { role: "assistant",
        content: JSON.stringify({ title: "新模型公布评测结果", summary: "测试结果来自仿真评测。" }) } }] });
    });
    assert.deepEqual(await fetchAiNewsDigest(12, { digestDate: day }),
      ["**[新模型公布评测结果](https://www.qbitai.com/1)**\n\n测试结果来自仿真评测。"]);

    let scheduled: Array<{ nextAttemptAt: Date; scheduledAt: Date }> = [];
    const early = new Date("2026-11-23T00:30:00Z");
    const scheduler = {
      schedulerState: { findUnique: async () => null, upsert: async () => {} },
      subscription: { findMany: async () => [] }, knowledgeSubscription: { findMany: async () => [] },
      digestSubscription: { findMany: async () => [{ id: "sub", createdAt: new Date(0), targetId: "u", targetType: "USER", digestType: "AI_NEWS", pushTimes: ["08:30"] }] },
      deliveryJob: { createMany: async ({ data }: { data: typeof scheduled }) => { scheduled = data; } },
      $transaction: async (fn: (tx: unknown) => Promise<void>) => fn(scheduler),
    };
    await enqueueDueJobs(scheduler as never, early, "Asia/Shanghai");
    assert.equal(scheduled.length, 1);
    assert.deepEqual(scheduled[0].scheduledAt, early);
    assert.deepEqual(scheduled[0].nextAttemptAt, early, "repository deliveries no longer wait on a provider cutoff");
  } finally {
    for (const key of ["AI_NEWS_PROVIDER", "QBITAI_CUTOFF_TIME", "LLM_API_KEY", "LLM_API_BASE_URL"]) {
      if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key];
    }
  }
});
