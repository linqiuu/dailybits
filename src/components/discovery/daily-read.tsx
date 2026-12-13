import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ArrowRight, NotebookText } from "lucide-react";
import { getCurrentSession, getSessionDepartmentKeys } from "@/lib/auth";
import { featuredEdition } from "@/lib/catalog/featured";
import { prisma } from "@/lib/prisma";
import { dateKey } from "@/lib/time";
import { MarkdownContent } from "@/components/ui/markdown-content";
import type { Prisma } from "@/generated/prisma/client";
import { KnowledgeCard } from "@/components/knowledge/knowledge-card";
import { Practice } from "./practice";

async function loadReading() {
  const session = await getCurrentSession();
  if (!session) return null;
  const now = Date.now();
  const today = dateKey(new Date(now), "Asia/Shanghai");
  const since = dateKey(new Date(now - 7 * 86400000), "Asia/Shanghai");
  const departments = await getSessionDepartmentKeys(session);
  const visible = { OR: [
    { visibility: "PUBLIC" as const }, { creatorId: session.user.id },
    { visibility: "PARTIAL" as const, visibleDepartments: { hasSome: departments } },
  ] };
  const target = { targetType: "USER" as const, targetId: session.user.id,
    status: { in: ["ACTIVE", "WAITING", "PAUSED"] } } satisfies Prisma.SubscriptionWhereInput;
  const shared = { id: true, title: true, subscriberCount: true, recommendedSubscriptionMode: true,
    creator: { select: { id: true, name: true, image: true } } } as const;
  const [channels, issues, banks, decks, subs, follows] = await Promise.all([
    prisma.digestChannel.findMany({ where: { active: true }, orderBy: { position: "asc" } }),
    prisma.digestCache.findMany({ where: { digestDate: { gte: since, lte: today } },
      select: { digestDate: true, digestType: true, items: true } }),
    prisma.questionBank.findMany({
      where: { ...visible, questions: { some: { status: "PUBLISHED" } } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 6,
      select: { ...shared, description: true, _count: { select: { questions: { where: { status: "PUBLISHED" } } } },
        subscriptionScheduleMode: true, subscriptionCadence: true,
        subscriptionWeekdays: true, subscriptionPushTimes: true,
        questions: { where: { status: "PUBLISHED" }, take: 4, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          select: { id: true, content: true, options: true, correctAnswer: true, explanation: true } } },
    }),
    prisma.knowledgeBank.findMany({
      where: { ...visible, points: { some: {} } }, take: 6,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: { ...shared, _count: { select: { points: true } }, points: { orderBy: { orderIndex: "desc" }, take: 1, select: { content: true } } },
    }),
    prisma.subscription.findMany({ where: target, select: { bankId: true } }),
    prisma.knowledgeSubscription.findMany({ where: target, select: { bankId: true } }),
  ]);
  const day = Math.floor(Date.parse(today) / 86400000);
  const samples = banks.flatMap(({ questions, _count, ...bank }) => questions.flatMap(q => {
    if (!Array.isArray(q.options) || q.options.length !== 4 || !q.options.every(o => typeof o === "string")
      || !/^[A-D]$/.test(q.correctAnswer)) return [];
    return [{ ...q, options: q.options as string[], bank: { ...bank, questionCount: _count.questions,
      isSubscribed: subs.some(sub => sub.bankId === bank.id), subscriptionCount: subs.length } }];
  }));
  const offset = samples.length ? day % samples.length : 0;
  const deck = decks.length ? decks[day % decks.length] : null;
  return { today, edition: featuredEdition(channels, issues, today),
    samples: [...samples.slice(offset), ...samples.slice(0, offset)],
    deck: deck && { ...deck, isSubscribed: follows.some(sub => sub.bankId === deck.id), subscriptionCount: follows.length } };
}

export async function DailyRead() {
  const data = await loadReading().catch(() => undefined);
  if (data === undefined) return <div role="alert" className="request-state">精选内容加载失败。<Link className="underline" href="/?channel=featured">重新加载</Link></div>;
  const { edition, deck, samples, today } = data ?? {};
  const href = edition ? "/?channel=digests&digest=" + encodeURIComponent(edition.channel) : "/?channel=digests";
  return (
    <div className="page-enter grid min-w-0 gap-9 lg:grid-cols-[minmax(0,1.6fr)_minmax(360px,1fr)] lg:gap-10">
      <article className="min-w-0">
        <div className="edition-heading">
          <h1 className="min-w-0 truncate text-2xl font-bold">{edition?.title ?? "资讯精选"}</h1>
          {edition && <time className="shrink-0 text-sm tabular-nums text-muted-foreground" dateTime={edition.date}>
            {edition.date !== today ? "往期 · " : ""}{edition.date}
          </time>}
          <Link className="edition-link ml-auto" href={href}>{edition ? "资讯订阅" : "全部资讯"} <ArrowUpRight /></Link>
        </div>
        <Image src="/edition.webp" width={1584} height={528} alt="" unoptimized priority className="mb-5 w-full rounded-lg" />
        {edition ? <>
          <MarkdownContent className="journal-copy">{edition.pages[0]}</MarkdownContent>
          <Link href={href} className="edition-link mt-5">查看完整栏目 <ArrowRight /></Link>
        </> : <p className="text-muted-foreground">{data ? "最近一周暂无新刊。" : "登录后查看最新一期资讯。"}</p>}
      </article>
      <aside className="min-w-0 lg:border-l lg:pl-10">
        <Practice samples={samples ?? []} loggedIn={!!data} />
        <section className="mt-7 border-t pt-6">
          <div className="edition-heading">
            <NotebookText className="edition-icon" />
            <h2>知识摘录</h2>
            <Link className="edition-link ml-auto" href="/?channel=knowledge">全部知识卡 <ArrowRight /></Link>
          </div>
          {deck ? <>
            <MarkdownContent className="line-clamp-5" textOnlyMedia>{deck.points[0].content}</MarkdownContent>
            <div className="edition-source">
              <Link href={"/knowledge/" + deck.id} className="truncate hover:underline">{deck.title}</Link>
              <KnowledgeCard {...deck} isLoggedIn actionOnly pointCount={deck._count.points} />
            </div>
          </> : <p className="text-sm text-muted-foreground">{data ? "暂无可读的知识卡。" : "登录后查看知识摘录。"}</p>}
        </section>
      </aside>
    </div>
  );
}
