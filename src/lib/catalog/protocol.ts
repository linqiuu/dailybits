import { z } from "zod";

const plain = (length: number) => z.string().trim().min(1).max(length)
  .regex(/^[^\r\n<>[\]]+$/u);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const channel = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/).refine(value => value !== "KNOWLEDGE");
const entry = z.strictObject({ id, title: plain(80), description: z.string().trim().max(300).default("") });
const distinct = <T extends { id: string }>(values: T[]) => new Set(values.map(v => v.id)).size === values.length;

export const catalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  questions: z.array(entry).max(100).refine(distinct),
  knowledge: z.array(entry).max(100).refine(distinct),
  digests: z.array(entry.extend({ id: channel })).max(100).refine(distinct),
});
export const questionsSchema = z.array(z.strictObject({
  id, content: z.string().trim().min(1).max(2000),
  options: z.array(z.string().trim().min(1).max(500)).length(4),
  correctAnswer: z.enum(["A", "B", "C", "D"]),
  explanation: z.string().trim().min(1).max(2000),
})).min(1).max(5000).refine(distinct);
export const knowledgeSchema = z.array(z.strictObject({
  id, content: z.string().trim().min(1).max(3000),
})).min(1).max(5000).refine(distinct);

const article = z.strictObject({
  id, title: plain(100), summary: plain(250), insight: plain(180).optional(),
  url: z.url({ protocol: /^https$/ }).max(512).refine(s => !/[\s()<>]/.test(s) && !new URL(s).username && !new URL(s).password),
});
const issueSchema = z.strictObject({
  date: z.iso.date(), channel, status: z.enum(["published", "empty"]),
  items: z.array(article).max(12).refine(distinct),
});

export function parseEdition(raw: unknown, type: string, date: string) {
  const issue = issueSchema.parse(raw);
  if (issue.date !== date || issue.channel !== type ||
      (issue.status === "empty") !== (issue.items.length === 0) ||
      new Set(issue.items.map(item => item.url)).size !== issue.items.length) {
    throw new Error("INVALID_EDITION");
  }
  const rows = issue.items.map((item, i) => [
    "**" + (i + 1) + ". [" + item.title + "](" + item.url + ")**",
    item.summary, item.insight,
  ].filter(Boolean).join("\n\n"));
  const pages: string[] = [];
  for (let i = 0; i < rows.length; i += 3) pages.push(rows.slice(i, i + 3).join("\n\n---\n\n"));
  return pages;
}

export const editionSchema = z.object({
  kind: z.literal("github-v1"), repository: z.string(), commit: z.string(),
  title: z.string(), pages: z.array(z.string()).max(4),
});
export function readEdition(items: unknown, repository?: string) {
  const result = editionSchema.safeParse(items);
  if (!result.success || (repository && repository !== result.data.repository)) return null;
  return result.data;
}
