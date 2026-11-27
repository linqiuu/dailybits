"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_PUSH_TIMES_PER_SUBSCRIPTION } from "@/types";
import { isValidPushTime } from "@/lib/subscriptions/schedule";

export function pushTimeError(times: string[]) {
  if (!times.length || times.some((time) => !isValidPushTime(time))) return "请填写有效的推送时间";
  if (new Set(times).size !== times.length) return "推送时间不能重复";
  return null;
}

export function PushTimeFields({ times, onChange, disabled, workdays }: {
  times: string[];
  onChange: (times: string[]) => void;
  disabled: boolean;
  workdays?: boolean;
}) {
  const group = times.length ? times : [""];
  const error = pushTimeError(times);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">推送时间 <span className="font-normal text-muted-foreground">· 北京时间</span></legend>
      {workdays && <p className="text-xs text-muted-foreground">仅工作日推送，跳过周末与法定节假日。</p>}
      {group.map((time, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input type="time" value={time} aria-label={`推送时间 ${i + 1}`} className="min-w-0 flex-1"
            onChange={(e) => onChange(group.map((value, index) => index === i ? e.target.value : value))} />
          {group.length > 1 && <Button type="button" size="icon" variant="ghost" aria-label={`移除第 ${i + 1} 个时间`} onClick={() => onChange(group.filter((_, index) => index !== i))}><X aria-hidden /></Button>}
        </div>
      ))}
      {error && <p role="status" className="text-xs text-destructive">{error}</p>}
      {group.length < MAX_PUSH_TIMES_PER_SUBSCRIPTION && <Button type="button" variant="ghost" size="sm" disabled={!!error || disabled}
        onClick={() => onChange([...times, ""])}><Plus aria-hidden />添加时间</Button>}
    </fieldset>
  );
}
