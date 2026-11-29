import { fetchAiNewsDigest, getDigestItemLimit } from "../src/lib/digest/sources";

async function main() {
  const days = process.argv.slice(2);
  if (!days.length || !days.every(day => /^\d{4}-\d{2}-\d{2}$/.test(day))) {
    throw new Error("Usage: node --import tsx scripts/preview-qbitai.ts YYYY-MM-DD [...]");
  }
  process.env.AI_NEWS_PROVIDER = "qbitai";
  for (const digestDate of days) {
    const pages = await fetchAiNewsDigest(getDigestItemLimit(), { digestDate });
    console.log("\n## " + digestDate + " · " + pages.length + " 页");
    pages.forEach((page, index) => console.log("\n### 第 " + (index + 1) + " 页\n\n" + page));
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
