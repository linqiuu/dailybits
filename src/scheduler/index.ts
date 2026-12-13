import "dotenv/config";
import cron from "node-cron";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type DeliveryKind } from "../generated/prisma/client.js";
import { isWorkingDay } from "../lib/subscriptions/workdays.js";
import { syncCatalog } from "../lib/catalog/sync.js";
import { drainDeliveryJobs, enqueueDueJobs } from "../lib/push/jobs.js";
import { validatePushConfiguration } from "../lib/push/adapter.js";
import { dateKey } from "../lib/time.js";
import { syncAnswerEvents } from "../lib/qa-events.js";
import { enrichAnswerIdentities } from "../lib/answers/identity.js";
import { validatePublicUrlConfiguration } from "../lib/push/subscription-management.js";
import { pushIntervalMs } from "../lib/push/pacing.js";

const missing = validatePushConfiguration();
if (missing.length) throw new Error(`Scheduler configuration missing: ${missing.join(", ")}`);
validatePublicUrlConfiguration();
console.info(`[Scheduler] Shared push interval: ${pushIntervalMs()} ms`);
if (!process.env.APP_PUBLIC_URL?.trim()) console.warn("[Scheduler] APP_PUBLIC_URL is not configured; subscription management links will be omitted");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const timezone = process.env.SCHEDULER_TIMEZONE || "Asia/Shanghai";

const runningKinds = new Set<DeliveryKind>();
let stopping = false;
let syncingAnswers = false;

let syncingCatalog = false;
function startCatalogSync() {
  if (stopping || syncingCatalog) return;
  syncingCatalog = true;
  void syncCatalog(prisma)
    .catch(() => console.error("[Scheduler] Catalog synchronization failed; keeping the last validated snapshot"))
    .finally(() => { syncingCatalog = false; });
}

async function tick() {
  const now = new Date();
  try {
    startCatalogSync();
    if (!isWorkingDay(now, timezone)) {
      await prisma.schedulerState.upsert({ where: { id: "main" }, create: { id: "main", lastTickAt: now }, update: { lastTickAt: now, lastErrorCode: null } });
      return;
    }
    await enqueueDueJobs(prisma, now, timezone);
  } catch {
    console.error("[Scheduler] Enqueue failed; retained delivery tasks will retry");
    await prisma.schedulerState.updateMany({ where: { id: "main" }, data: { lastErrorCode: "ENQUEUE_FAILED" } }).catch(() => {});
  }
}

function startWorkers() {
  if (stopping || !isWorkingDay(new Date(), timezone)) return;
  for (const kind of ["QUESTION", "KNOWLEDGE", "DIGEST"] as const) {
    if (runningKinds.has(kind)) continue;
    runningKinds.add(kind);
    void drainDeliveryJobs(prisma, timezone, kind)
      .catch(() => console.error(`[Scheduler] ${kind} worker failed; its task lease is recoverable`))
      .finally(() => runningKinds.delete(kind));
  }
}

const task = cron.schedule("* * * * *", tick, { timezone, noOverlap: true });
const workerTimer = setInterval(startWorkers, 5000);
function startAnswerSync() {
  if (syncingAnswers || stopping) return;
  syncingAnswers = true;
  void syncAnswerEvents(prisma)
    .catch(() => console.error("[Scheduler] Answer synchronization unavailable"))
    .then(() => enrichAnswerIdentities(prisma))
    .catch(() => console.error("[Scheduler] Answer identity enrichment unavailable"))
    .finally(() => { syncingAnswers = false; });
}
const answerTimer = setInterval(startAnswerSync, 60000);
startAnswerSync();
void tick().then(startWorkers);
console.info(`[Scheduler] Started for ${dateKey(new Date(), timezone)}, timezone=${timezone}`);

async function shutdown() {
  stopping = true;
  clearInterval(workerTimer);
  clearInterval(answerTimer);
  await task.stop();
  // Unfinished jobs retain their lease and stable key for the next process.
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
