import test from "node:test";
import assert from "node:assert/strict";
import { featuredEdition } from "./featured";

const channels = ["A", "B"].map(id => ({ id, repository: "org/demo" }));
const today = "2026-12-13";
function issue(type: string, date = today, pages = ["News"], repository = "org/demo") {
  return { digestType: type, digestDate: date, items: { kind: "github-v1", title: type, repository, commit: "demo", pages } };
}

test("reading prioritizes the newest valid issue then the catalogue order", () => {
  const previous = issue("A", "2026-12-12");
  assert.equal(featuredEdition(channels, [previous, issue("B")], today)?.channel, "B");
  assert.equal(featuredEdition(channels, [issue("B"), issue("A")], today)?.channel, "A");
  assert.equal(featuredEdition(channels, [previous, issue("B", today, [])], today)?.date, previous.digestDate);
});

test("reading excludes future, retired, wrong repository, invalid or empty issues", () => {
  assert.equal(featuredEdition(channels, [issue("C"), issue("A", "2026-12-14"),
    issue("A", today, ["old"], "org/other"), issue("B", today, []), { ...issue("B"), items: {} }], today), null);
});
