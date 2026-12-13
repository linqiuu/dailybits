
export function SkeletonCard() {
  return (
    <div className="space-y-3 border-t py-5 motion-safe:animate-pulse" aria-hidden="true">
      <div className="flex items-center justify-between gap-4"><div className="h-5 w-2/5 rounded bg-muted" /><div className="h-7 w-14 rounded bg-muted" /></div>
      <div className="h-3 w-3/4 rounded bg-muted" />
      <div className="h-3 w-1/3 rounded bg-muted" />
    </div>
  );
}

export function SkeletonCardGrid({ catalog = false }: { catalog?: boolean }) {
  return (
    <div className={catalog ? "catalog-grid" : "grid grid-cols-1 gap-x-6 md:grid-cols-2"} role="status" aria-label="内容加载中">
      {(catalog ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4]).map((i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}
