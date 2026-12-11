import assert from "node:assert/strict";
import test from "node:test";
import { drainDeliveryJobs, jobDedupeKey, retryAt } from "./jobs";

test("delivery keys stay stable across retries and distinguish slots and subscriptions", () => {
  const key = jobDedupeKey("QUESTION", "sub-1", "2026-10-13", "09:00");
  assert.equal(key, jobDedupeKey("QUESTION", "sub-1", "2026-10-13", "09:00"));
  assert.notEqual(key, jobDedupeKey("QUESTION", "sub-1", "2026-10-13", "14:00"));
  assert.equal(key.length, 64);
});
test("job retries respect Retry-After even when it exceeds the normal backoff cap", () => {
  const now = new Date("2026-10-13T01:00:00Z");
  assert.equal(retryAt(now, 1, 3600000).toISOString(), "2026-10-13T02:00:00.000Z");
  assert.equal(retryAt(now, 8).getTime() - now.getTime(), 600000);
});

test("accepted delivery retries only local recording with backoff and stops at the limit", async () => {
  for (const attempts of [3, 8]) {
    const receipt = { ok: true, status: "accepted", messageId: "msg-test" };
    const updates: Array<{ status?: string; lastErrorCode?: string; receipt?: unknown; nextAttemptAt?: Date }> = [];
    let claimed = false;
    let recordingAttempts = 0;
    const db = {
      $queryRaw: async () => claimed ? [] : (claimed = true, [{ id: "test", lockToken: "lease", attempts, receipt, payload: { payload: {} } }]),
      $transaction: async () => { recordingAttempts++; throw new Error("local write failed"); },
      deliveryJob: { updateMany: async ({ data }: { data: (typeof updates)[number] }) => { updates.push(data); } },
    };
    const before = Date.now();
    await drainDeliveryJobs(db as never, "Asia/Shanghai");
    const last = updates.at(-1)!;
    assert.equal(recordingAttempts, 1);
    assert.deepEqual(last.receipt, receipt);
    assert.equal(last.status, attempts === 8 ? "FAILED" : "PENDING");
    assert.equal(last.lastErrorCode, attempts === 8 ? "LOCAL_RECORDING_EXHAUSTED" : "LOCAL_RECORDING_RETRY");
    assert.ok(last.nextAttemptAt!.getTime() >= retryAt(new Date(before), attempts).getTime());
  }
});
