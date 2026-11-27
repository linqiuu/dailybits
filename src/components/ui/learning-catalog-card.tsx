import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { CalendarClock, Check, Users } from "lucide-react";

interface LearningCatalogCardProps {
  href: string;
  title: string;
  description?: string | null;
  creator: string;
  count: number;
  countLabel: string;
  subscribers: number;
  schedule: string;
  icon: ComponentType<{ className?: string; }>;
  tone?: "blue" | "teal";
  activity?: ReactNode;
  subscribed: boolean;
  action?: ReactNode;
}

export function LearningCatalogCard({
  href, title, description, creator, count, countLabel, subscribers, schedule,
  icon: Icon, tone = "blue", activity, subscribed, action,
}: LearningCatalogCardProps) {
  return (
    <article className="learning-card" data-tone={tone}>
      <div className="learning-body">
        <div className="learning-cover">
          <Icon className="size-4" aria-hidden />
          <strong>{count}</strong><span>{countLabel}</span>
        </div>
        <div className="min-w-0">
          <h2 className="learning-title">
            <Link href={href} className="learning-link" title={title}>{title}</Link>
          </h2>
          <div className="learning-meta">
            <span className="truncate" title={creator}>{creator}</span>
            <span className="inline-flex shrink-0 items-center gap-1"><Users className="size-3.5" aria-hidden />{subscribers} 人订阅</span>
          </div>
          {description ? <p className="learning-description">{description}</p> : null}
        </div>
      </div>
      {activity ? <p className="text-xs text-muted-foreground">{activity}</p> : null}
      <div className="learning-footer">
        <span className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-muted-foreground" title={schedule}>
          <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-2">{schedule}</span>
        </span>
        <div className="learning-action">
          {subscribed ? <span className="inline-flex items-center gap-1 text-xs font-medium text-success"><Check className="size-3.5" aria-hidden />已订阅</span> : action}
        </div>
      </div>
    </article>
  );
}
