import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";

import { Item, ItemActions, ItemContent, ItemDescription } from "./item";

interface LearningCatalogCardProps {
  href: string;
  title: string;
  description?: string | null;
  creator: string;
  count: number;
  countLabel: string;
  subscribers: number;
  schedule: string;
  activity?: ReactNode;
  subscribed: boolean;
  action?: ReactNode;
  actionOnly?: boolean;
}

export function LearningCatalogCard({
  href, title, description, creator, count, countLabel, subscribers, schedule,
  activity, subscribed, action, actionOnly,
}: LearningCatalogCardProps) {
  const control = subscribed ? <span className="inline-flex items-center gap-1 text-xs font-medium text-success"><Check className="size-3.5" aria-hidden />已订阅</span> : action;
  if (actionOnly) return control;
  return (
    <Item render={<article />} className="learning-entry relative h-full flex-col flex-nowrap items-stretch rounded-none border-0 border-t border-border px-0 py-5">
      <ItemContent className="min-w-0 gap-1.5">
        <h2 className="learning-title">
          <Link href={href} className="learning-link" title={title}>{title}</Link>
        </h2>
        {description ? <ItemDescription className="learning-description line-clamp-2">{description}</ItemDescription> : null}
        <div className="learning-meta">
          <span>{count} {countLabel}</span><span>{subscribers} 份订阅</span>
          <span className="truncate" title={creator}>{creator}</span>
        </div>
        {activity ? <p className="text-xs leading-5 text-muted-foreground">{activity}</p> : null}
      </ItemContent>
      <div className="mt-auto flex min-w-0 items-center justify-between gap-2">
        <span className="text-xs leading-5 text-muted-foreground">{schedule}</span>
        <ItemActions className="learning-action">
        {control}
        </ItemActions>
      </div>
    </Item>
  );
}
