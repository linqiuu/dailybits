import { atZonedTime, dateKey } from "../time";

export function qbitaiCutoff(): string {
  const time = process.env.QBITAI_CUTOFF_TIME ?? "09:30";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Invalid QBITAI_CUTOFF_TIME");
  return time;
}

export function qbitaiWindow(day: string) {
  const time = qbitaiCutoff();
  const end = atZonedTime(day, time);
  const start = new Date(end.getTime() - 86400000);
  // WordPress filters on site-local post_date; verify each result against date_gmt below.
  return { start, end, after: dateKey(start) + "T" + time + ":00", before: day + "T" + time + ":00" };
}

type Post = { title?: { rendered?: string }; content?: { rendered?: string }; date_gmt?: string; link?: string };

const aiTopic = /人工智能|机器人|机器学习|深度学习|神经网络|智能体|大模型|世界模型|具身|强化学习|算力|智驾|自动驾驶|智能驾驶|多模态|端侧模型|生成式|[AＡ][IＩ]|GPT|Claude|Gemini|DeepSeek|Anthropic|OpenAI|英伟达|推理引擎|量化模型|[Tt]oken/i;

function plain(html: string) {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code: string) => {
      const n = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : Number(code);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

export function selectQbitaiPosts(posts: Post[], window: ReturnType<typeof qbitaiWindow>, limit: number) {
  const urls = new Set<string>();
  const titles = new Set<string>();
  return posts.flatMap(post => {
    const published = Date.parse(post?.date_gmt + "Z");
    if (!(published >= +window.start && published < +window.end)) return [];
    const title = plain(post.title?.rendered ?? "");
    const body = plain(post.content?.rendered ?? "").replace(/^.{0,90}?公众号\s*[Qq]bitAI\s*/i, "");
    if (!title || !body || !aiTopic.test(title + " " + body.slice(0, 450)) ||
        /活动预告|报名开启|立即报名|参会指南|招募令|全议程公布/.test(title)) return [];
    let link: URL;
    try { link = new URL(post.link ?? ""); } catch { return []; }
    if (link.protocol !== "https:" || !["www.qbitai.com", "qbitai.com"].includes(link.hostname)) return [];
    link.hash = ""; link.search = "";
    const score = Number(/开源|发布|模型|实测|研究|测评|训练|机器人|评测/.test(title));
    return [{ title, body, url: link.href, published, score }];
  }).sort((a, b) => b.score - a.score || b.published - a.published || a.url.localeCompare(b.url))
    .filter(item => {
      const key = item.title.replace(/[\p{P}\p{Z}]/gu, "").toLowerCase();
      if (urls.has(item.url) || titles.has(key)) return false;
      urls.add(item.url); titles.add(key);
      return true;
    }).slice(0, limit);
}

export function shortNewsText(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 120) return clean;
  const head = clean.slice(0, 120);
  const stop = Math.max(...["。", "！", "？"].map(mark => head.lastIndexOf(mark)));
  return stop >= 30 ? head.slice(0, stop + 1) : head.slice(0, 119).trimEnd() + "…";
}

export function excerptFromBody(body: string): string {
  const sentences = (body.slice(0, 1800).match(/[^。！？]+[。！？]/g) ?? [])
    .map((s, index) => ({ text: s.trim(), index }))
    .filter(s => s.text.length >= 14 && s.text.length <= 120 && !/[！？]$|公众号|发自凹非寺/.test(s.text))
    .map(s => ({ ...s, score: Number(aiTopic.test(s.text)) * 2 +
      Number(/发布|提出|支持|开源|推出|实现|实验|展示|测试|生成|达到|搭载|训练/.test(s.text)) * 2 +
      Number(/\d/.test(s.text)) }));
  const selected: typeof sentences = [];
  let length = 0;
  for (const s of sentences.sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (length + s.text.length > 120 || selected.some(other => other.text === s.text)) continue;
    selected.push(s); length += s.text.length;
    if (length >= 80 || selected.length >= 3) break;
  }
  return selected.length ? selected.sort((a, b) => a.index - b.index).map(s => s.text).join("") : shortNewsText(body);
}
