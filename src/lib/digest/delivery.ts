import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import type { DigestPushPayload, DigestType, TargetType } from "../../types";
import { pushToTarget } from "../push/adapter";
import { withSubscriptionManagement } from "../push/subscription-management";
import { isDeliverableDigestType } from "./options";
import { fetchDigestItems, getAihotDigestMode, getAiNewsProvider, getAiNewsTitle, getAiNewsDigestCacheDate, getDigestItemLimit } from "./sources";
import { qbitaiCutoff, qbitaiWindow } from "./qbitai";

export function getDigestDate(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function resolveDigestReceiver(
  prisma: PrismaClient,
  targetType: TargetType,
  targetId: string,
): Promise<string> {
  if (targetType === "GROUP") {
    return targetId;
  }
  const user = await prisma.user.findUnique({
    where: { id: targetId },
    select: { uid: true },
  });
  if (!user?.uid) throw new Error("RECIPIENT_UNAVAILABLE");
  return user.uid;
}

export async function pushDigestToTarget(payload: DigestPushPayload): Promise<boolean> {
  return pushToTarget(payload);
}

export function buildDigestPushLogKey(input: {
  targetType: TargetType;
  targetId: string;
  digestType: DigestType;
  digestDate: string;
  pushTime: string;
}) {
  return {
    targetType_targetId_digestType_digestDate_pushTime: input,
  };
}

function getDigestTitle(type: DigestType): string {
  if (type === "GITHUB_TRENDING") return "GitHub Trending Daily";
  if (type === "AI_NEWS") return getAiNewsTitle();
  if (type === "ARXIV_AI_PAPERS") return "arXiv AI Papers Daily";
  return "Daily Digest";
}

const DIGEST_FETCH_FAILURE_KIND = "digest-fetch-failure";
const DEFAULT_DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES = 180;

interface DigestFetchFailureCache {
  kind: typeof DIGEST_FETCH_FAILURE_KIND;
  message: string;
  failedAt: string;
  retryAfter: string;
}

export function getDigestFetchFailureCooldownMs(): number {
  const minutes = Number(
    process.env.DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES ??
      DEFAULT_DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES,
  );
  const normalized = Number.isFinite(minutes) && minutes > 0
    ? minutes
    : DEFAULT_DIGEST_FETCH_FAILURE_COOLDOWN_MINUTES;
  return normalized * 60 * 1000;
}

export function buildDigestFetchFailureCache(
  message: string,
  now = new Date(),
  cooldownMs = getDigestFetchFailureCooldownMs(),
): DigestFetchFailureCache {
  return {
    kind: DIGEST_FETCH_FAILURE_KIND,
    message,
    failedAt: now.toISOString(),
    retryAfter: new Date(now.getTime() + cooldownMs).toISOString(),
  };
}

function parseDigestFetchFailureCache(value: unknown): DigestFetchFailureCache | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== DIGEST_FETCH_FAILURE_KIND) return null;
  if (
    typeof record.message !== "string" ||
    typeof record.failedAt !== "string" ||
    typeof record.retryAfter !== "string"
  ) {
    return null;
  }
  return {
    kind: DIGEST_FETCH_FAILURE_KIND,
    message: record.message,
    failedAt: record.failedAt,
    retryAfter: record.retryAfter,
  };
}

export function isActiveDigestFetchFailureCache(
  value: unknown,
  now = new Date(),
): boolean {
  const failure = parseDigestFetchFailureCache(value);
  if (!failure) return false;
  const retryAfterMs = new Date(failure.retryAfter).getTime();
  return Number.isFinite(retryAfterMs) && retryAfterMs > now.getTime();
}

function aiNewsCacheKind(): string {
  const provider = getAiNewsProvider();
  if (provider === "qbitai") return "qbitai-24h-v1:" + qbitaiCutoff();
  return provider === "aihot" ? `aihot-only-v1:${getAihotDigestMode()}` : "unsupported";
}

export function isEmptyNewsEdition(value: unknown): boolean {
  return getAiNewsProvider() === "qbitai" && !!value && typeof value === "object" &&
    "kind" in value && value.kind === aiNewsCacheKind() && "pages" in value &&
    Array.isArray(value.pages) && value.pages.length === 0;
}

export function parseCachedItems(items: unknown, digestType: DigestType): string[] | null {
  if (digestType === "AI_NEWS") {
    if (!items || typeof items !== "object" || !("kind" in items) ||
        items.kind !== aiNewsCacheKind() || !("pages" in items)) return null;
    items = items.pages;
  }
  if (!Array.isArray(items)) return null;
  const normalized = items.filter((item): item is string => typeof item === "string");
  if (normalized.length !== items.length) return null;
  return normalized.length > 0 &&
    normalized.every((item) => {
      const value = item.trim();
      const isTablePage = value.includes("\n| ") && value.includes("\n| ---");
      const isNumberedListPage = /(^|\n)\*\*\d+\. .+\*\*/.test(value);
      const isPlainListPage = /(^|\n)\*\*\[[^\]]+\]\([^)]+\)\*\*/.test(value);
      const isListPage = isNumberedListPage || isPlainListPage;
      return value.startsWith("### ") ? isTablePage || isListPage : isListPage;
    })
    ? normalized
    : null;
}

export async function getDigestItemsForDate(
  prisma: PrismaClient,
  digestType: DigestType,
  digestDate: string,
  options: { signalEmptyEdition?: boolean } = {},
): Promise<string[]> {
  function emptyEdition(): string[] {
    if (options.signalEmptyEdition) throw new Error("EMPTY_NEWS_EDITION");
    return [];
  }
  if (digestType === "AI_NEWS" && getAiNewsProvider() === "qbitai" &&
      +qbitaiWindow(digestDate).end > Date.now()) return [];
  const cached = await prisma.digestCache.findUnique({
    where: {
      digestType_digestDate: {
        digestType,
        digestDate,
      },
    },
  });
  const cachedItems = parseCachedItems(cached?.items, digestType);
  if (cachedItems) return cachedItems;
  if (digestType === "AI_NEWS" && isEmptyNewsEdition(cached?.items)) return emptyEdition();
  const cache = cached?.items;
  const sameSource = digestType !== "AI_NEWS" || (cache && typeof cache === "object" &&
    "sourceKind" in cache && cache.sourceKind === aiNewsCacheKind());
  if (sameSource && isActiveDigestFetchFailureCache(cache)) {
    const failure = parseDigestFetchFailureCache(cached?.items);
    console.warn(
      `[Digest] Skip ${digestType} fetch until ${failure?.retryAfter}: ${failure?.message}`,
    );
    return [];
  }

  try {
    const items = await fetchDigestItems(
      digestType,
      getDigestItemLimit(),
      { digestDate },
    );
    const stored = digestType === "AI_NEWS" ? { kind: aiNewsCacheKind(), pages: items } : items;
    await prisma.digestCache.upsert({
      where: {
        digestType_digestDate: {
          digestType,
          digestDate,
        },
      },
      update: {
        items: stored,
        fetchedAt: new Date(),
      },
      create: {
        digestType,
        digestDate,
        items: stored,
      },
    });
    if (items.length || digestType !== "AI_NEWS" || getAiNewsProvider() !== "qbitai") return items;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failureCache = JSON.parse(
      JSON.stringify({ ...buildDigestFetchFailureCache(message), ...(digestType === "AI_NEWS" && { sourceKind: aiNewsCacheKind() }) }),
    ) as Prisma.InputJsonValue;
    await prisma.digestCache.upsert({
      where: {
        digestType_digestDate: {
          digestType,
          digestDate,
        },
      },
      update: {
        items: failureCache,
        fetchedAt: new Date(),
      },
      create: {
        digestType,
        digestDate,
        items: failureCache,
      },
    });
    console.warn(`[Digest] Cached ${digestType} fetch failure for ${digestDate}: ${message}`);
    return [];
  }
  return emptyEdition();
}

export async function runDueDigestSubscriptions(
  prisma: PrismaClient,
  currentTime: string,
  timezone: string,
): Promise<void> {
  const now = new Date();
  const scheduleDate = getDigestDate(now, timezone);
  const subscriptions = await prisma.digestSubscription.findMany({
    where: {
      isActive: true,
      pushTimes: { has: currentTime },
    },
  });

  const itemCache = new Map<string, Promise<string[]>>();
  for (const sub of subscriptions) {
    try {
      const digestType = sub.digestType as DigestType;
      if (!isDeliverableDigestType(digestType)) {
        console.warn(`[Digest] Skip disabled digest type ${digestType}`);
        continue;
      }
      const contentDate =
        digestType === "AI_NEWS"
          ? getAiNewsDigestCacheDate(now, timezone)
          : scheduleDate;
      const alreadyPushed = await prisma.digestPushLog.findUnique({
        where: buildDigestPushLogKey({
          targetType: sub.targetType as TargetType,
          targetId: sub.targetId,
          digestType,
          digestDate: scheduleDate,
          pushTime: currentTime,
        }),
      });
      if (alreadyPushed) continue;

      const cacheKey = `${digestType}:${contentDate}`;
      if (!itemCache.has(cacheKey)) {
        itemCache.set(
          cacheKey,
          getDigestItemsForDate(prisma, digestType, contentDate),
        );
      }
      const items = await itemCache.get(cacheKey)!;
      if (items.length === 0) {
        console.warn(`[Digest] No items for ${digestType}`);
        continue;
      }

      const receiver = await resolveDigestReceiver(
        prisma,
        sub.targetType as TargetType,
        sub.targetId,
      );
      const success = await pushDigestToTarget(withSubscriptionManagement({
        receiver,
        title: getDigestTitle(digestType),
        items,
        digestType,
        digestDate: contentDate,
        idempotencyKey: [
          "dailybits",
          "digest",
          sub.targetType,
          sub.targetId,
          digestType,
          scheduleDate,
          currentTime,
        ].join(":"),
      }, sub.targetType, sub.targetId));

      if (success) {
        await prisma.digestPushLog.create({
          data: {
            targetType: sub.targetType,
            targetId: sub.targetId,
            digestType: sub.digestType,
            digestDate: scheduleDate,
            pushTime: currentTime,
          },
        });
        console.log(`[Digest] Pushed ${digestType} to ${sub.targetType}:${sub.targetId}`);
      }
    } catch (error) {
      console.error(`[Digest] Error for subscription ${sub.id}:`, error);
    }
  }
}
