"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { startLogin, useSession } from "@/lib/client-auth";
import {
  CalendarClock,
  Check,

  Github,
  Newspaper,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidPushTime } from "@/lib/subscriptions/schedule";
import { RequestState } from "@/components/ui/request-state";
import type { DigestSubscriptionCounts } from "@/lib/digest/subscription-counts";
import type { DigestType, TargetType } from "@/types";

interface DigestSubscription {
  id: string;
  digestType: DigestType;
  pushTimes: string[];
  isActive: boolean;
}

interface DigestSubscriptionListProps {
  initialChannel?: string;
  targetType?: TargetType;
  targetId?: string;
  title?: string;
  description?: string;
  mine?: boolean;
}

interface DigestOption {
  type: DigestType;
  title: string;
  description: string;
  pages: string[] | null;
  retired: boolean;
}

function getTime(sub?: DigestSubscription) {
  return sub?.pushTimes[0] ?? "09:00";
}

export function DigestSubscriptionList({
  initialChannel,
  targetType = "USER",
  targetId,
  title = "每日精选",
  description,
  mine = false,
}: DigestSubscriptionListProps = {}) {
  const { status } = useSession();
  const [subscriptions, setSubscriptions] = useState<DigestSubscription[]>([]);
  const [groupSubscribedTypes, setGroupSubscribedTypes] = useState<DigestType[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [savingType, setSavingType] = useState<DigestType | null>(null);
  const [editingType, setEditingType] = useState<DigestType | null>(null);
  const actionRefs = useRef<Partial<Record<DigestType, HTMLButtonElement | null>>>({});
  const returnFocusTo = useRef<DigestType | null>(null);
  const [subscriberCounts, setSubscriberCounts] = useState<DigestSubscriptionCounts>({});
  const [countsAvailable, setCountsAvailable] = useState(false);
  const [options, setOptions] = useState<DigestOption[]>([]);
  const [chosen, choose] = useState(initialChannel ?? "");
  const [today, setToday] = useState("");
  const [syncFailed, setSyncFailed] = useState(false);
  const [frequency, setFrequency] = useState("工作日");
  const [draftTimes, setDraftTimes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (editingType) {
      returnFocusTo.current = editingType;
    } else if (!savingType && returnFocusTo.current) {
      actionRefs.current[returnFocusTo.current]?.focus();
      returnFocusTo.current = null;
    }
  }, [editingType, savingType]);

  const subscriptionByType = useMemo(() => {
    const map = new Map<DigestType, DigestSubscription>();
    for (const sub of subscriptions) {
      map.set(sub.digestType, sub);
    }
    return map;
  }, [subscriptions]);

  const isGroupTarget = targetType === "GROUP";
  const collectionEndpoint =
    isGroupTarget
      ? `/api/group/${targetId}/digest-subscriptions`
      : "/api/digest-subscriptions/mine";
  const createEndpoint =
    isGroupTarget
      ? `/api/group/${targetId}/digest-subscriptions`
      : "/api/digest-subscriptions";
  const itemEndpoint = (id: string) =>
    isGroupTarget
      ? `/api/group/${targetId}/digest-subscriptions/${id}`
      : `/api/digest-subscriptions/${id}`;

  const refresh = useCallback(async () => {
    setFailed(false);
    const guest = !isGroupTarget && status === "unauthenticated";
    const res = await fetch(guest ? "/api/digest-subscriptions" : collectionEndpoint, { cache: "no-store" });
    if (!res.ok) throw new Error("Unavailable");
    const data = await res.json();
    if (!Array.isArray(data.channels)) throw new Error("Invalid response");
    setOptions(data.channels);
    setToday(data.today);
    setFrequency(data.workingDays ? "工作日" : "每日");
    setSyncFailed(data.syncFailed);
    setCountsAvailable(!!data.subscriberCounts);
    setSubscriberCounts(data.subscriberCounts ?? {});
    setGroupSubscribedTypes(data.subscribedTypes ?? []);
    const items = guest ? [] : data.subscriptions;
    if (items) {
      setSubscriptions(items);
      setDraftTimes((prev) => {
        const next = { ...prev };
        for (const sub of items as DigestSubscription[]) {
          next[sub.digestType] = sub.pushTimes[0] ?? next[sub.digestType];
        }
        return next;
      });
    } else { setFailed(true); throw new Error("Invalid response"); }
  }, [collectionEndpoint, isGroupTarget, status]);

  useEffect(() => {
    if (status === "loading") return;
    const timer = window.setTimeout(() => {
      refresh()
        .catch(() => setFailed(true))
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [status, refresh, targetType]);

  const subscribe = async (option: DigestOption, pushTime: string) => {
    if (!isValidPushTime(pushTime)) {
      toast.error("请选择有效的推送时间");
      return;
    }
    setSavingType(option.type);
    try {
      const res = await fetch(createEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          digestType: option.type,
          pushTimes: [pushTime],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "订阅失败");
        return;
      }
      toast.success(isGroupTarget ? `已订阅到群 ${targetId}` : "已订阅每日摘要");
      await refresh();
      setEditingType(null);
    } catch {
      toast.error("订阅失败，请稍后再试");
    } finally {
      setSavingType(null);
    }
  };

  const updateTime = async (sub: DigestSubscription, pushTime: string) => {
    if (!isValidPushTime(pushTime)) {
      toast.error("请选择有效的推送时间");
      return;
    }
    setSavingType(sub.digestType);
    try {
      const res = await fetch(itemEndpoint(sub.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pushTimes: [pushTime] }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "更新时间失败");
        return;
      }
      toast.success("推送时间已更新");
      setEditingType(null);
      await refresh();
    } catch {
      toast.error("更新时间失败，请稍后再试");
    } finally {
      setSavingType(null);
    }
  };

  const unsubscribe = async (sub: DigestSubscription) => {
    if (!confirm("确定取消这个每日摘要订阅吗？")) return;
    setSavingType(sub.digestType);
    try {
      const res = await fetch(itemEndpoint(sub.id), {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "取消订阅失败");
        return;
      }
      toast.success("已取消订阅");
      await refresh();
    } catch {
      toast.error("取消订阅失败，请稍后再试");
    } finally {
      setSavingType(null);
    }
  };

  if (failed) return <RequestState title="资讯暂时加载失败" onRetry={() => void refresh().catch(() => setFailed(true))} />;
  if (loading) return <RequestState title="正在加载资讯" loading />;
  const visible = mine ? options.filter(item => subscriptionByType.has(item.type)) : options;
  const option = visible.find(item => item.type === chosen) ?? visible[0];
  if (!option) return <EmptyState variant="compact" description="" title={mine ? "暂无资讯订阅" : syncFailed ? "资讯目录暂不可用" : "暂无资讯栏目"} />;
  const sub = subscriptionByType.get(option.type);
  const isSaving = savingType === option.type;
  const isEditing = editingType === option.type;
  const managedByOther = isGroupTarget && !sub && groupSubscribedTypes.includes(option.type);

  return (
    <section className="grid grid-cols-[minmax(200px,25%)_minmax(0,1fr)] gap-9 py-2" aria-label={title}>
      <nav className="space-y-1" aria-label="资讯栏目">
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">{title}</h2>
        {description && <p>{description}</p>}
        {visible.map(item => {
          const selected = item.type === option.type;
          const Icon = item.type === "GITHUB_TRENDING" ? Github : Newspaper;
          const following = subscriptionByType.has(item.type) || groupSubscribedTypes.includes(item.type);
          return <Button key={item.type} variant={selected ? "secondary" : "ghost"}
            className="w-full justify-start gap-2.5 h-auto py-3" aria-pressed={selected}
            disabled={savingType !== null} onClick={() => { choose(item.type); setEditingType(null); }}>
            <Icon aria-hidden />
            <span className="truncate" title={item.title}>{item.title}</span>
            {following && <Check className="ml-auto" aria-label="已订阅" />}
          </Button>;
        })}
      </nav>
      <article className="min-w-0 max-w-4xl space-y-4" key={option.type}>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <time>{today}</time>
          {countsAvailable && <span className="flex items-center gap-1"><Users className="size-3.5" />{subscriberCounts[option.type] ?? 0} 份订阅</span>}
        </div>
        <h2 className="text-2xl font-semibold break-words">{option.title}</h2>
        <p className="break-words text-sm text-muted-foreground">{option.description}</p>
        {isEditing ? (
          <form className="digest-editor" onSubmit={(event) => {
            event.preventDefault();
            const pushTime = String(new FormData(event.currentTarget).get("pushTime") ?? "");
            void (sub ? updateTime(sub, pushTime) : subscribe(option, pushTime));
          }} aria-label={`${option.title}推送设置`}>
            {isGroupTarget ? <p className="break-all text-xs text-muted-foreground">接收群：{targetId} · 中国标准时间（UTC+8）</p> : null}
            <div className="space-y-2">
              <Label htmlFor={`digest-time-${targetType}-${targetId ?? "self"}-${option.type}`}>{frequency}推送时间（北京时间）</Label>
              <Input id={`digest-time-${targetType}-${targetId ?? "self"}-${option.type}`} className="h-9 w-36" name="pushTime" type="time" required autoFocus
                value={draftTimes[option.type] ?? getTime(sub)} disabled={isSaving}
                onChange={(event) => setDraftTimes((prev) => ({ ...prev, [option.type]: event.target.value }))} />
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" className="h-9" disabled={isSaving} onClick={() => {
                setEditingType(null);
                setDraftTimes((prev) => ({ ...prev, [option.type]: getTime(sub) }));
              }}>取消</Button>
              <Button type="submit" className="h-9" disabled={isSaving}>{isSaving ? "保存中…" : sub ? "保存" : isGroupTarget ? "确认订阅到群" : "确认订阅"}</Button>
            </div>
          </form>
        ) : (
          <div className="digest-footer">
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {sub ? <><Check className="size-3.5 text-success" aria-hidden /><span>已订阅 · {frequency} {getTime(sub)}</span></> : managedByOther ? <><Check className="size-3.5 text-success" aria-hidden /><span>群已订阅</span></> : <><CalendarClock className="size-3.5" aria-hidden /><span>{frequency}推送 · 时间自选</span></>}
            </div>
            {status !== "authenticated" ? <Button className="h-9" variant="outline" onClick={startLogin}>登录后订阅</Button> : sub ? (
              <div className="flex gap-1">
                {!option.retired && <Button ref={(node) => { actionRefs.current[option.type] = node; }} variant="ghost" className="h-9 text-muted-foreground" onClick={() => setEditingType(option.type)} disabled={savingType !== null}><Pencil className="size-3.5" aria-hidden />修改时间</Button>}
                <Button variant="ghost" className="size-9 text-muted-foreground hover:text-destructive" size="icon" title={`取消订阅 ${option.title}`} aria-label={`取消订阅 ${option.title}`} onClick={() => unsubscribe(sub)} disabled={savingType !== null}><Trash2 className="size-3.5" aria-hidden /></Button>
              </div>
            ) : managedByOther ? <span className="text-xs text-muted-foreground">由其他用户管理</span> : <Button ref={(node) => { actionRefs.current[option.type] = node; }} className="h-9 px-3" onClick={() => setEditingType(option.type)} disabled={savingType !== null}><Plus className="size-3.5" aria-hidden />{isGroupTarget ? "订阅到群" : "订阅"}</Button>}
          </div>
        )}
        {!mine && !option.retired && <div className="border-t pt-4">
          {status !== "authenticated" ? null : option.pages?.length ?
            option.pages.map((page, i) => <MarkdownContent key={i} className="journal-copy mb-5 break-words border-b pb-5 last:border-0">{page}</MarkdownContent>) :
            <p className="text-sm text-muted-foreground">{option.pages ? "本期无更新" : syncFailed ? "今日内容暂不可用" : "今日尚未出刊"}</p>}
        </div>}
      </article>
    </section>
  );
}
