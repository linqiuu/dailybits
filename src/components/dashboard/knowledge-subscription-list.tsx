"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { learningModeLabels, learningStatusLabels, pushOrderLabels } from "@/lib/subscriptions/policy";
import type { LearningSubscriptionMode, LearningSubscriptionStatus, SubscriptionPushOrder } from "@/types";
import { RequestState } from "@/components/ui/request-state";

interface KnowledgeSubscriptionItem {
  id: string;
  bankId: string;
  mode: LearningSubscriptionMode;
  pushOrder?: SubscriptionPushOrder;
  status: LearningSubscriptionStatus;
  pushTimes: string[];
  bank: { id: string; title: string };
  pointCount: number;
  pushedCount: number;
}

export function KnowledgeSubscriptionList() {
  const [subscriptions, setSubscriptions] = useState<KnowledgeSubscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
    const res = await fetch("/api/knowledge-subscriptions/mine");
    if (!res.ok) throw new Error("Unavailable");
    const data = await res.json();
    if (Array.isArray(data)) {
      setSubscriptions(data);
    } else throw new Error("Invalid response");
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      refresh()
        .catch(() => toast.error("知识卡片订阅加载失败"))
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const unsubscribe = async (sub: KnowledgeSubscriptionItem) => {
    if (!confirm(`确定取消订阅「${sub.bank.title}」吗？`)) return;
    setCancellingId(sub.id);
    try {
      const res = await fetch(`/api/knowledge-subscriptions/${sub.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "取消订阅失败");
        return;
      }
      toast.success("已取消订阅");
      setSubscriptions((prev) => prev.filter((item) => item.id !== sub.id));
    } catch {
      toast.error("取消订阅失败，请稍后再试");
    } finally {
      setCancellingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <h2 className="panel-title text-lg">知识卡片订阅</h2>
        <Card className="animate-pulse">
          <CardContent className="pt-6">
            <div className="h-5 w-48 rounded bg-muted" />
            <div className="mt-2 h-4 w-full rounded bg-muted" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (failed) return <RequestState title="知识卡片订阅暂时加载失败" onRetry={() => void refresh()} />;
  if (subscriptions.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="panel-title text-lg">知识卡片订阅</h2>
        <EmptyState
          title="还没有知识卡片订阅"
          description="订阅一个知识库，每天收到一张 Markdown 知识卡。"
          illustration="book"
          action={{ label: "去发现知识卡片", href: "/?channel=knowledge" }}
          variant="compact"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="panel-title text-lg">知识卡片订阅</h2>
      <div className="space-y-3">
        {subscriptions.map((sub) => (
          <Card
            key={sub.id}
            className="directory-record rounded-none border-0 border-t py-4 [&>[data-slot]]:px-0"
          >
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <CardTitle className="break-words text-lg font-semibold">{sub.bank.title}</CardTitle>
                <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline">{learningStatusLabels[sub.status]}</Badge><Badge variant="outline">{learningModeLabels[sub.mode]}</Badge><Badge variant="outline">{pushOrderLabels[sub.pushOrder ?? "SEQUENTIAL"]}</Badge>
                  {sub.pushTimes.map((time) => (
                    <Badge key={time} variant="secondary">
                      {time}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  已推送 {sub.pushedCount} / {sub.pointCount} 张知识卡
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={`/knowledge/${sub.bankId}`} />}
                  nativeButton={false}
                >
                  管理订阅
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => unsubscribe(sub)}
                  disabled={cancellingId === sub.id || sub.status === "COMPLETED"}
                >
                  <Trash2 className="size-3.5" />
                  取消订阅
                </Button>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}
