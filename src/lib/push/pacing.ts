import type { PrismaClient } from "../../generated/prisma/client";

export function pushIntervalMs(raw = process.env.SCHEDULER_PUSH_INTERVAL_MS ?? "1000"): number {
  const ms = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(ms) || ms > 60000) {
    throw new Error("SCHEDULER_PUSH_INTERVAL_MS must be an integer from 0 to 60000");
  }
  return ms;
}

export async function waitForPushSlot(db: PrismaClient, expiresAt: Date, ms = pushIntervalMs()) {
  for (;;) {
    const remaining = expiresAt.getTime() - Date.now();
    if (remaining <= 0) throw new Error("DELIVERY_EXPIRED");
    if (!ms) return;
    // Conditional upsert is atomic across workers. No reservation or DB lock is held during sleep.
    const acquired = await db.$executeRaw`
      INSERT INTO "SchedulerState" ("id","lastTickAt","updatedAt")
      VALUES ('push-rate-limit', clock_timestamp() AT TIME ZONE 'UTC', clock_timestamp() AT TIME ZONE 'UTC')
      ON CONFLICT ("id") DO UPDATE SET "lastTickAt" = clock_timestamp() AT TIME ZONE 'UTC',
        "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
      WHERE "SchedulerState"."lastTickAt" + ${ms} * interval '1 millisecond' <= (clock_timestamp() AT TIME ZONE 'UTC')`;
    if (acquired) {
      if (Date.now() >= expiresAt.getTime()) throw new Error("DELIVERY_EXPIRED");
      return;
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(remaining, ms + Math.random() * Math.min(ms, 100))));
  }
}
