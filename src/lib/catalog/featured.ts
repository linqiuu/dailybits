import { readEdition } from "./protocol";

// Reading only: the dispatcher must always use the exact scheduled date.
export function featuredEdition(
  channels: { id: string; repository: string }[],
  caches: { digestType: string; digestDate: string; items: unknown }[],
  today: string,
) {
  const priority = new Map(channels.map((channel, index) => [channel.id, index]));
  const candidates = caches.filter(c => c.digestDate <= today && priority.has(c.digestType))
    .sort((a, b) => b.digestDate.localeCompare(a.digestDate) ||
      priority.get(a.digestType)! - priority.get(b.digestType)!);
  for (const row of candidates) {
    const channel = channels[priority.get(row.digestType)!];
    const edition = readEdition(row.items, channel.repository);
    if (edition?.pages.some(page => page.trim())) {
      return { channel: channel.id, date: row.digestDate, title: edition.title, pages: edition.pages };
    }
  }
  return null;
}
