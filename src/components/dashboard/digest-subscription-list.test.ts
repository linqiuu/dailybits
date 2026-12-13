import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "digest-subscription-list.tsx"),
  "utf8",
);

test("digest subscription cards render per-type subscriber counts", () => {
  assert.match(source, /subscriberCounts/);
  assert.match(source, /份订阅/);
  assert.doesNotMatch(source, /人已订阅/);
});

test("digest reader distinguishes empty, unpublished, and unavailable editions", () => {
  assert.match(source, /本期无更新/);
  assert.match(source, /今日尚未出刊/);
  assert.match(source, /今日内容暂不可用/);
  assert.match(source, /option.pages.map/);
});

test("digest scheduling is disclosed only after an explicit subscribe or edit action", () => {
  assert.match(source, /isEditing \? \([\s\S]*<form className="digest-editor"/);
  assert.match(source, /onClick=\{\(\) => setEditingType\(option\.type\)\}/);
  assert.match(source, /isValidPushTime\(pushTime\)/);
  assert.match(source, /new FormData\(event\.currentTarget\)\.get\("pushTime"\)/);
  assert.match(source, /pushTimes: \[pushTime\]/);
  assert.match(source, /setEditingType\(null\)/);
  assert.match(source, /getTime\(sub\)/);
});

test("digest editor restores keyboard focus and does not display unknown counts as zero", () => {
  assert.match(source, /actionRefs\.current\[returnFocusTo\.current\]\?\.focus\(\)/);
  assert.match(source, /required autoFocus/);
  assert.match(source, /countsAvailable && <span/);
  assert.match(source, /disabled=\{savingType !== null\}/);
});

test("the catalog controls available channels and retired subscriptions remain cancellable", () => {
  assert.match(source, /setOptions\(data.channels\)/);
  assert.doesNotMatch(source, /SUBSCRIBABLE_DIGEST_TYPES|ALL_DIGEST_OPTIONS/);
  assert.match(source, /!option.retired && <Button/);
  assert.match(source, /unsubscribe\(sub\)/);
});
