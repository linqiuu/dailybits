"use client";

import { useEffect, useState } from "react";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSession } from "@/lib/client-auth";
import { AuthenticationState } from "@/components/authentication-state";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/workbench";
import { RequestState } from "@/components/ui/request-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Channel = { type: string; title: string };
interface Preview { empty?: boolean; title?: string; digestDate?: string; pages: string[]; fetchedAt?: string; banks?: Array<{ id: string; title: string }>; selectedBankId?: string; }


export default function DigestPreviewPage() {
  const { status } = useSession();
  const [selected, setKind] = useState("");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [date, setDate] = useState("");
  const [today, setToday] = useState("");
  const kind = selected || channels[0]?.type || "";
  const [bankId, setBankId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (status !== "authenticated") return;
    const controller = new AbortController();
    fetch("/api/digest-subscriptions", { signal: controller.signal })
      .then(res => { if (!res.ok) throw new Error(); return res.json(); })
      .then(data => {
        setToday(data.today);
        setChannels([...data.channels, { type: "KNOWLEDGE", title: "知识卡片" }]);
      }).catch(() => { if (!controller.signal.aborted) { setFailed(true); setLoading(false); } });
    return () => controller.abort();
  }, [status]);
  useEffect(() => {
    if (status !== "authenticated" || !kind) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setFailed(false);
      const query = new URLSearchParams({ kind });
      if (date && kind !== "KNOWLEDGE") query.set("date", date);
      if (kind === "KNOWLEDGE" && bankId) query.set("bankId", bankId);
      fetch(`/api/digest/preview?${query}`, { signal: controller.signal, cache: "no-store" })
        .then(response => { if (!response.ok) throw new Error("Unavailable"); return response.json(); })
        .then(data => { if (!controller.signal.aborted) { setPreview(data); setIndex(0); } })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [status, kind, bankId, reload, date]);
  if (status !== "authenticated") return <AuthenticationState />;
  return <div className="mx-auto w-full max-w-3xl space-y-5 page-enter">
    <PageHeader title="推送卡片预览" />
    <div className="flex flex-wrap items-center gap-3">
      <Select value={kind} onValueChange={value => setKind(value || "")}>
        <SelectTrigger aria-label="选择栏目" className="w-72"><SelectValue>{channels.find(c => c.type === kind)?.title ?? "选择栏目"}</SelectValue></SelectTrigger>
        <SelectContent>{channels.map(c => <SelectItem key={c.type} value={c.type}>{c.title}</SelectItem>)}</SelectContent>
      </Select>
      {kind !== "KNOWLEDGE" && <Input type="date" aria-label="出刊日期" className="w-44" max={today} value={date || today} onChange={e => setDate(e.target.value)} />}
      {kind === "KNOWLEDGE" && !!preview?.banks?.length && <Select value={bankId || preview.selectedBankId} onValueChange={value => setBankId(value || "")}><SelectTrigger aria-label="选择知识库" className="w-64"><SelectValue placeholder="选择知识库">{preview.banks.find(bank => bank.id === (bankId || preview.selectedBankId))?.title ?? "选择知识库"}</SelectValue></SelectTrigger><SelectContent>{preview.banks.map(bank => <SelectItem value={bank.id} key={bank.id}>{bank.title}</SelectItem>)}</SelectContent></Select>}
    </div>
    {loading ? <RequestState title="正在加载卡片" loading /> : failed ? <RequestState title="卡片暂时加载失败" onRetry={() => kind ? setReload(value => value + 1) : window.location.reload()} /> : !preview?.pages.length ? <EmptyState title={kind === "KNOWLEDGE" ? "暂无可预览的知识卡片" : preview?.empty ? "本期无更新" : "此日期暂无已同步日报"} description={kind === "KNOWLEDGE" ? "先在知识库中添加内容。" : ""} variant="compact" /> : <div className="mx-auto w-full max-w-3xl">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>{preview.digestDate}</span>
        <span>{preview.fetchedAt ? new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(preview.fetchedAt)) : ""}</span>
      </div>
      <section className="preview-card min-h-[240px] p-7" aria-live="polite" aria-atomic="true">
        {preview.title && <MarkdownContent className="mb-4 font-semibold">{preview.title}</MarkdownContent>}
        <MarkdownContent className="animate-in fade-in duration-150" key={index}>{preview.pages[index]}</MarkdownContent>
      </section>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{index + 1} / {preview.pages.length}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="icon-sm" aria-label="上一页" title="上一页" disabled={index === 0} onClick={() => setIndex(value => value - 1)}><ChevronLeft className="size-4" /></Button>
          <Button variant="outline" size="icon-sm" aria-label="下一页" title="下一页" disabled={index === preview.pages.length - 1} onClick={() => setIndex(value => value + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </div>}
  </div>;
}
