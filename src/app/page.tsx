import { Suspense } from "react";
import Link from "next/link";
import { PanelsTopLeft } from "lucide-react";
import { BankExplorer } from "@/components/bank/bank-explorer";
import { DigestSubscriptionList } from "@/components/dashboard/digest-subscription-list";
import { KnowledgeExplorer } from "@/components/knowledge/knowledge-explorer";
import { DailyRead } from "@/components/discovery/daily-read";

export default async function Home({ searchParams }: {
  searchParams: Promise<{ channel?: string; digest?: string }>;
}) {
  const { channel, digest } = await searchParams;
  if (channel !== "banks" && channel !== "knowledge" && channel !== "digests") {
    return (
      <Suspense fallback={<p className="request-state" aria-busy="true">正在加载精选内容…</p>}>
        <DailyRead />
      </Suspense>
    );
  }

  return (
    <div className="page-enter space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          {channel === "banks" ? "题库" : channel === "knowledge" ? "知识卡" : "资讯与热榜"}
        </h1>
        {channel !== "banks" && <Link href="/digest-preview" className="edition-link">
          <PanelsTopLeft className="size-4" /> 卡片预览
        </Link>}
      </div>
      {channel === "banks" ? <BankExplorer showCreate={false} emptyVariant="compact" layout="list" />
        : channel === "knowledge" ? <KnowledgeExplorer showCreate={false} emptyVariant="compact" layout="list" />
        : <DigestSubscriptionList key={digest} initialChannel={digest} />}
    </div>
  );
}
