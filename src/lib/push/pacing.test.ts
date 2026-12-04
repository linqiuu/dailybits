import assert from "node:assert/strict";
import test from "node:test";
import { pushIntervalMs, waitForPushSlot } from "./pacing";
import { PrismaClient } from "../../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

test("scheduler accepts an explicit opt-out but rejects malformed intervals", () => {
  for (const n of ["0", "500", "60000"]) assert.equal(pushIntervalMs(n), Number(n));
  for (const n of ["", "-1", "1.5", "off", "60001"]) assert.throws(() => pushIntervalMs(n));
});

test("busy workers wait for admission and expired jobs cannot send", async () => {
  let calls = 0;
  const db = { $executeRaw: async () => Number(++calls === 2) } as never;
  await waitForPushSlot(db, new Date(Date.now() + 5000), 1);
  assert.equal(calls, 2);
  await waitForPushSlot(db, new Date(Date.now() + 5000), 0);
  await assert.rejects(waitForPushSlot(db, new Date(0), 1), /DELIVERY_EXPIRED/);
  assert.equal(calls, 2);
});

test("concurrent senders share one PostgreSQL pacing record", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL! }) });
  try {
    const times = await Promise.all(Array.from({ length: 5 }, async () => {
      await waitForPushSlot(db, new Date(Date.now() + 15000), 100);
      return performance.now();
    }));
    times.sort((a, b) => a - b);
    assert.ok(times[4] - times[0] >= 380, "five simultaneous requests must not burst");
  } finally { await db.$disconnect(); }
});
