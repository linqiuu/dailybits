import { externalFetch } from "../http/outbound";
import { catalogSchema, knowledgeSchema, parseEdition, questionsSchema } from "./protocol";

export function repositoryName() {
  const value = (process.env.CONTENT_REPOSITORY ?? "linqiuu/dailybits-content").trim();
  if (!/^[\w-]+\/[\w-][\w.-]*$/.test(value)) throw new Error("INVALID_CONTENT_REPOSITORY");
  return value.toLowerCase();
}

export function syncInterval() {
  const minutes = Number(process.env.CONTENT_SYNC_MINUTES || 15);
  if (!Number.isInteger(minutes) || minutes < 2 || minutes > 1440) throw new Error("INVALID_SYNC_INTERVAL");
  return minutes * 60_000;
}

async function getJson(url: string, optional = false) {
  const response = await externalFetch(url, { redirect: "error", cache: "no-store" });
  if (!response.ok) {
    await response.body?.cancel();
    if (optional && response.status === 404) return null;
    throw new Error("CONTENT_HTTP_" + response.status);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("EMPTY_BODY");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 4 * 1024 * 1024) {
      await reader.cancel();
      throw new Error("CONTENT_TOO_LARGE");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "")) as unknown;
}

export async function fetchCatalog(repository: string, date: string, previous?: string | null, fetchJson = getJson) {
  const head = await fetchJson("https://api.github.com/repos/" + repository + "/commits/main");
  const commit = (head as { sha?: string })?.sha;
  if (!commit || !/^[a-f0-9]{40}$/.test(commit)) throw new Error("INVALID_REVISION");
  const cursor = [repository, commit, date].join(":");
  if (cursor === previous) return null;
  // Pin every file to one commit, even if main advances during the download.
  const base = "https://raw.githubusercontent.com/" + repository + "/" + commit + "/";
  const catalog = catalogSchema.parse(await fetchJson(base + "catalog.json"));
  const questions = [];
  const knowledge = [];
  const digests = [];
  for (const entry of catalog.questions) {
    const items = questionsSchema.parse(await fetchJson(base + "questions/" + entry.id + ".json"));
    questions.push({ ...entry, items });
  }
  for (const entry of catalog.knowledge) {
    const items = knowledgeSchema.parse(await fetchJson(base + "knowledge/" + entry.id + ".json"));
    knowledge.push({ ...entry, items });
  }
  for (const entry of catalog.digests) {
    const path = "digests/" + entry.id + "/" + date + ".json";
    const raw = await fetchJson(base + path, true);
    const pages = raw === null ? null : parseEdition(raw, entry.id, date);
    digests.push({ ...entry, pages });
  }
  return { cursor, repository, commit, date, questions, knowledge, digests };
}
export type Snapshot = NonNullable<Awaited<ReturnType<typeof fetchCatalog>>>;
