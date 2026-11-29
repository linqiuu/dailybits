import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDigestFetchFailureCache,
  buildDigestPushLogKey,
  parseCachedItems,
  getDigestFetchFailureCooldownMs,
  getDigestItemsForDate,
  isActiveDigestFetchFailureCache,
  runDueDigestSubscriptions,
} from "./delivery";

test("digest push log key includes push time so the same digest can push at a new time today", () => {
  const first = buildDigestPushLogKey({
    targetType: "USER",
    targetId: "user-1",
    digestType: "GITHUB_TRENDING",
    digestDate: "2026-05-08",
    pushTime: "09:00",
  });
  const second = buildDigestPushLogKey({
    targetType: "USER",
    targetId: "user-1",
    digestType: "GITHUB_TRENDING",
    digestDate: "2026-05-08",
    pushTime: "10:30",
  });

  assert.deepEqual(first, {
    targetType_targetId_digestType_digestDate_pushTime: {
      targetType: "USER",
      targetId: "user-1",
      digestType: "GITHUB_TRENDING",
      digestDate: "2026-05-08",
      pushTime: "09:00",
    },
  });
  assert.notDeepEqual(first, second);
});

test("digest fetch failures are active only until their retry time", () => {
  const now = new Date("2026-05-09T01:00:00.000Z");
  const failure = buildDigestFetchFailureCache("GET arXiv failed: 429", now, 60 * 60 * 1000);

  assert.equal(
    isActiveDigestFetchFailureCache(failure, new Date("2026-05-09T01:30:00.000Z")),
    true,
  );
  assert.equal(
    isActiveDigestFetchFailureCache(failure, new Date("2026-05-09T02:00:01.000Z")),
    false,
  );
});

test("digest fetch failure cooldown defaults to three hours", () => {
  const original = process.env.DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES;
  delete process.env.DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES;

  try {
    assert.equal(getDigestFetchFailureCooldownMs(), 180 * 60 * 1000);
  } finally {
    if (original === undefined) {
      delete process.env.DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES;
    } else {
      process.env.DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES = original;
    }
  }
});

test("digest cache accepts list-formatted markdown pages", async () => {
  const cachedItems = [
    [
      "**[AI news](https://example.com/news)**",
      "",
      "这是一条列表格式的摘要。",
    ].join("\n"),
  ];
  assert.equal(parseCachedItems(cachedItems, "AI_NEWS"), null);
  assert.deepEqual(parseCachedItems(cachedItems, "GITHUB_TRENDING"), cachedItems);
  const prisma = {
    digestCache: {
      findUnique: async () => ({ items: { kind: "aihot-only-v1:daily", pages: cachedItems } }),
      upsert: async () => {
        throw new Error("cached list pages should not refetch");
      },
    },
  };

  const items = await getDigestItemsForDate(
    prisma as never,
    "AI_NEWS",
    "2026-05-14",
  );

  assert.deepEqual(items, cachedItems);
});

test("scheduler skips disabled arXiv paper digest subscriptions before fetch or push work", async () => {
  let pushLogLookupCount = 0;
  let cacheLookupCount = 0;
  let pushLogCreateCount = 0;

  const prisma = {
    digestSubscription: {
      findMany: async () => [
        {
          id: "sub-paper",
          targetType: "USER",
          targetId: "user-1",
          digestType: "ARXIV_AI_PAPERS",
          pushTimes: ["09:40"],
          isActive: true,
        },
      ],
    },
    digestPushLog: {
      findUnique: async () => {
        pushLogLookupCount += 1;
        return null;
      },
      create: async () => {
        pushLogCreateCount += 1;
      },
    },
    digestCache: {
      findUnique: async () => {
        cacheLookupCount += 1;
        return {
          items: [
            [
              "**[Paper](https://example.com/paper)**",
              "",
              "论文摘要。",
            ].join("\n"),
          ],
        };
      },
      upsert: async () => {
        throw new Error("disabled digests should not fetch or cache");
      },
    },
    user: {
      findUnique: async () => ({ uid: "uid-1" }),
    },
  };

  await runDueDigestSubscriptions(prisma as never, "09:40", "Asia/Shanghai");

  assert.equal(pushLogLookupCount, 0);
  assert.equal(cacheLookupCount, 0);
  assert.equal(pushLogCreateCount, 0);
});
