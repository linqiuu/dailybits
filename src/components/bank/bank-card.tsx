"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { LearningCatalogCard } from "@/components/ui/learning-catalog-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { AdvancedPolicyFields } from "./subscription-policy-fields";
import type { LearningSubscriptionMode, SubscriptionPushOrder } from "@/types";
import { toast } from "sonner";
import { isGroupId } from "@/lib/groups/identity";
import {
  MAX_SUBSCRIPTIONS_PER_TARGET,
  DEFAULT_PUSH_TIMES,
  type SubscriptionCadence,
  type SubscriptionScheduleMode,
} from "@/types";
import {
  formatSubscriptionSchedule,
} from "@/lib/subscriptions/schedule";

export interface BankCardProps {
  id: string;
  title: string;
  description: string | null;
  creator: { id: string; name: string | null; image: string | null; uid?: string | null; };
  questionCount: number;
  subscriberCount: number;
  answerCount?: number;
  correctAnswerCount?: number;
  answererCount?: number;
  subscriptionScheduleMode: SubscriptionScheduleMode;
  subscriptionCadence: SubscriptionCadence;
  subscriptionWeekdays: number[];
  subscriptionPushTimes: string[];
  recommendedSubscriptionMode?: LearningSubscriptionMode;
  actionOnly?: boolean;
  isLoggedIn?: boolean;
  isSubscribed?: boolean;
  subscriptionCount?: number;
  targetType?: "USER" | "GROUP";
  targetId?: string;
  onSubscribed?: () => void;
}

export function BankCard({
  id,
  title,
  description,
  creator,
  questionCount,
  subscriberCount,
  answerCount = 0,
  correctAnswerCount = 0,
  answererCount = 0,
  subscriptionScheduleMode,
  subscriptionCadence,
  subscriptionWeekdays,
  subscriptionPushTimes,
  recommendedSubscriptionMode = "CURRENT_EDITION",
  actionOnly,
  isLoggedIn = false,
  isSubscribed = false,
  subscriptionCount = 0,
  targetType = "USER",
  targetId,
  onSubscribed,
}: BankCardProps) {
  const [subscribed, setSubscribed] = useState(isSubscribed);
  const [subCount, setSubCount] = useState(subscriberCount);
  const [open, setOpen] = useState(false);
  const [pushTimes, setPushTimes] = useState<string[]>([...DEFAULT_PUSH_TIMES]);
  const [loading, setLoading] = useState(false);
  const [endCondition, setEndCondition] = useState<"END_AFTER_COMPLETE" | "REPEAT_N_TIMES">(
    "END_AFTER_COMPLETE"
  );
  const [repeatCount, setRepeatCount] = useState(0);
  const [mode, setMode] = useState(recommendedSubscriptionMode);
  const [pushOrder, setPushOrder] = useState<SubscriptionPushOrder>("SEQUENTIAL");

  const atSubLimit = subscriptionCount >= MAX_SUBSCRIPTIONS_PER_TARGET;
  const fixedSchedule = subscriptionScheduleMode === "FIXED";
  const scheduleSummary = formatSubscriptionSchedule({
    subscriptionScheduleMode,
    subscriptionCadence,
    subscriptionWeekdays,
    subscriptionPushTimes,
  });
  const accuracy =
    answerCount > 0 ? Math.round((correctAnswerCount / answerCount) * 1000) / 10 : null;

  const handleSubscribe = async () => {
    if (targetType === "GROUP" && !isGroupId(targetId)) {
      toast.error("群号无效，请重新选择接收群");
      return;
    }
    const timeError = !fixedSchedule && pushTimeError(pushTimes);
    if (timeError) {
      toast.error(timeError);
      return;
    }
    if (endCondition === "REPEAT_N_TIMES" && (!Number.isFinite(repeatCount) || repeatCount < 1)) {
      toast.error("循环次数须为大于 0 的整数");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(targetType === "GROUP" ? `/api/group/${targetId}/subscriptions` : "/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankId: id,
          ...(!fixedSchedule ? { pushTimes } : {}),
          mode,
          pushOrder,
          endCondition,
          repeatCount: endCondition === "REPEAT_N_TIMES" ? repeatCount : 0,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error ?? "订阅失败");
        return;
      }
      toast.success(targetType === "GROUP" ? `已订阅到群 ${targetId}` : "订阅成功");
      setSubscribed(true);
      setSubCount((c) => c + 1);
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
      actionOnly={actionOnly}
      href={`/bank/${id}`}
      title={title}
      description={description}
      creator={creator.name || "未知创建者"}
      count={questionCount}
      countLabel="道题"
      subscribers={subCount}
      schedule={scheduleSummary}
      subscribed={subscribed}
      activity={accuracy !== null ? `${answererCount} 人答题 · ${answerCount} 次作答 · 正确率 ${accuracy}%` : undefined}
      action={isLoggedIn ? (
        <>
          {atSubLimit ? (
            <Badge variant="secondary" className="text-xs text-muted-foreground">
              订阅数已满 {MAX_SUBSCRIPTIONS_PER_TARGET}/{MAX_SUBSCRIPTIONS_PER_TARGET}
            </Badge>
          ) : (
            <Dialog open={open} onOpenChange={(next) => {
              if (loading) return;
              if (next) {
                setMode(recommendedSubscriptionMode);
                setPushOrder("SEQUENTIAL");
                setPushTimes([...DEFAULT_PUSH_TIMES]);
                setEndCondition("END_AFTER_COMPLETE");
                setRepeatCount(0);
              }
              setOpen(next);
            }}>
              <DialogTrigger render={<Button variant="outline" className="h-8 gap-1 px-3" />}>
                <Plus className="size-3.5" aria-hidden />
                {targetType === "GROUP" ? "订阅到群" : "订阅"}
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="break-words pr-8 leading-snug">订阅「{title}」</DialogTitle>
                  {targetType === "GROUP" ? <DialogDescription className="break-all">接收群：{targetId}</DialogDescription> : null}
                </DialogHeader>
                <div className="space-y-4">
                  {!fixedSchedule && <PushTimeFields times={pushTimes} onChange={setPushTimes} disabled={loading} workdays />}
                  {fixedSchedule && <p className="text-sm text-muted-foreground">{scheduleSummary}</p>}
                  <AdvancedPolicyFields mode={mode} onModeChange={setMode} pushOrder={pushOrder} onPushOrderChange={setPushOrder} endCondition={endCondition} repeatCount={repeatCount}
                    onReviewChange={(end, count) => { setEndCondition(end); setRepeatCount(count); }} disabled={loading} />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)} disabled={loading}>
                    取消
                  </Button>
                  <Button onClick={handleSubscribe} disabled={loading || (!fixedSchedule && !!pushTimeError(pushTimes))}>
                    {loading ? "订阅中..." : targetType === "GROUP" ? "确认订阅到群" : "确认订阅"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </>
      ) : <Button variant="ghost" className="h-9 px-2 text-primary" render={<Link href={`/bank/${id}`} />} nativeButton={false}>查看详情</Button>}
    />
  );
}
