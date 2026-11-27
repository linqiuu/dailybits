"use client";

import Link from "next/link";
import { useState } from "react";
import { BookMarked, Plus } from "lucide-react";
import { toast } from "sonner";
import { isGroupId } from "@/lib/groups/identity";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LearningCatalogCard } from "@/components/ui/learning-catalog-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PushTimeFields, pushTimeError } from "@/components/bank/push-time-fields";
import {
  DEFAULT_KNOWLEDGE_PUSH_TIMES,
  MAX_KNOWLEDGE_SUBSCRIPTIONS_PER_TARGET,
} from "@/types";
import { SubscriptionPolicyFields } from "@/components/bank/subscription-policy-fields";
import type { LearningSubscriptionMode, SubscriptionPushOrder } from "@/types";

export interface KnowledgeCardProps {
  id: string;
  title: string;
  description?: string | null;
  creator: { id: string; name: string | null; image: string | null; uid?: string | null; };
  pointCount: number;
  subscriberCount: number;
  recommendedSubscriptionMode?: LearningSubscriptionMode;
  isLoggedIn?: boolean;
  isSubscribed?: boolean;
  subscriptionCount?: number;
  targetType?: "USER" | "GROUP";
  targetId?: string;
  onSubscribed?: () => void;
}

export function KnowledgeCard({
  id,
  title,
  description,
  creator,
  pointCount,
  subscriberCount,
  recommendedSubscriptionMode = "FOLLOW_UPDATES",
  isLoggedIn = false,
  isSubscribed = false,
  subscriptionCount = 0,
  targetType = "USER",
  targetId,
  onSubscribed,
}: KnowledgeCardProps) {
  const [subscribed, setSubscribed] = useState(isSubscribed);
  const [subCount, setSubCount] = useState(subscriberCount);
  const [open, setOpen] = useState(false);
  const [pushTimes, setPushTimes] = useState<string[]>([
    ...DEFAULT_KNOWLEDGE_PUSH_TIMES,
  ]);
  const [mode, setMode] = useState(recommendedSubscriptionMode);
  const [pushOrder, setPushOrder] = useState<SubscriptionPushOrder>("SEQUENTIAL");
  const [loading, setLoading] = useState(false);

  const atSubLimit = subscriptionCount >= MAX_KNOWLEDGE_SUBSCRIPTIONS_PER_TARGET;

  const handleSubscribe = async () => {
    if (targetType === "GROUP" && !isGroupId(targetId)) {
      toast.error("群号无效，请重新选择接收群");
      return;
    }
    const timeError = pushTimeError(pushTimes);
    if (timeError) {
      toast.error(timeError);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/knowledge-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankId: id, pushTimes, targetType, targetId, mode, pushOrder }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "订阅失败");
        return;
      }
      toast.success(targetType === "GROUP" ? `已订阅到群 ${targetId}` : "订阅成功，将按设定时间推送知识卡片");
      setSubscribed(true);
      setSubCount((count) => count + 1);
      setOpen(false);
      onSubscribed?.();
    } catch {
      toast.error("订阅失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <LearningCatalogCard
      href={`/knowledge/${id}`}
      title={title}
      description={description}
      creator={creator.name || "未知创建者"}
      count={pointCount}
      countLabel="张知识卡"
      subscribers={subCount}
      icon={BookMarked}
      tone="teal"
      schedule="订阅时设置推送时间"
      subscribed={subscribed}
      action={isLoggedIn ? (
        <>
          {atSubLimit ? (
            <Badge variant="secondary" className="text-xs text-muted-foreground">
              订阅数已满
            </Badge>
          ) : (
            <Dialog open={open} onOpenChange={(next) => {
              if (loading) return;
              if (next) {
                setMode(recommendedSubscriptionMode);
                setPushOrder("SEQUENTIAL");
                setPushTimes([...DEFAULT_KNOWLEDGE_PUSH_TIMES]);
              }
              setOpen(next);
            }}>
              <DialogTrigger render={<Button variant="outline" className="h-8 gap-1 px-2.5 text-primary" />}>
                <Plus className="size-3.5" aria-hidden />
                {targetType === "GROUP" ? "订阅到群" : "订阅"}
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="break-words pr-8 leading-snug">订阅「{title}」</DialogTitle>
                  {targetType === "GROUP" ? <DialogDescription className="break-all">接收群：{targetId}</DialogDescription> : null}
                </DialogHeader>
                <div className="space-y-4">
                  <SubscriptionPolicyFields mode={mode} onModeChange={setMode} pushOrder={pushOrder} onPushOrderChange={setPushOrder} disabled={loading} />
                  <PushTimeFields times={pushTimes} onChange={setPushTimes} disabled={loading} />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)} disabled={loading}>
                    取消
                  </Button>
                  <Button onClick={handleSubscribe} disabled={loading || !!pushTimeError(pushTimes)}>
                    {loading ? "订阅中..." : targetType === "GROUP" ? "确认订阅到群" : "确认订阅"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </>
      ) : <Button variant="ghost" className="h-9 px-2 text-primary" render={<Link href={`/knowledge/${id}`} />} nativeButton={false}>查看详情</Button>}
    />
  );
}
