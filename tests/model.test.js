import { test } from "node:test";
import assert from "node:assert/strict";
import { bySortOrder, idsToClear, watchNames, isSelfEcho, selfEchoKey } from "../src/model.js";
import { isNumericAmount, stepAmount } from "../src/model.js";
import { shouldDeferRefresh } from "../src/model.js";

test("bySortOrder sorts by sort_order then created_at", () => {
  const rows = [{sort_order:2,created_at:"b"},{sort_order:1,created_at:"a"},{sort_order:1,created_at:"z"}];
  assert.deepEqual(bySortOrder(rows).map(r=>r.sort_order), [1,1,2]);
});

test("idsToClear removes checked non-watched, keeps watched", () => {
  const items = [
    {id:"a",checked:true,watch:false},   // clear
    {id:"b",checked:true,watch:true},    // KEEP (watched)
    {id:"c",checked:false,watch:false},  // keep (not checked)
  ];
  assert.deepEqual(idsToClear(items), ["a"]);
});

test("watchNames returns only watched item names", () => {
  const items = [{name:"Chicken",watch:true},{name:"Milk",watch:false},{name:"Coffee",watch:true}];
  assert.deepEqual(watchNames(items), ["Chicken","Coffee"]);
});

test("isSelfEcho matches own writes by id+updated_at; a partner's later edit passes through", () => {
  // main.js registers `${id}@${updated_at}` after a write resolves; the matching echo is skipped.
  const pending = new Set([selfEchoKey({ id: "i1", updated_at: "t1" })]);
  assert.equal(isSelfEcho({ id: "i1", updated_at: "t1" }, pending), true);   // own echo → skip
  assert.equal(isSelfEcho({ id: "i1", updated_at: "t2" }, pending), false);  // partner edited same row → refresh
  assert.equal(isSelfEcho({ id: "remote", updated_at: "t9" }, pending), false);
  assert.equal(isSelfEcho(undefined, pending), false);                        // null-safe
});

test("isNumericAmount only true for plain integers", () => {
  assert.equal(isNumericAmount("3"), true);
  assert.equal(isNumericAmount(" 3 "), true);
  assert.equal(isNumericAmount("500 g"), false);
  assert.equal(isNumericAmount(""), false);
});
test("stepAmount steps integers (min 1) and leaves text amounts alone", () => {
  assert.equal(stepAmount("2", 1), "3");
  assert.equal(stepAmount("1", -1), "1");
  assert.equal(stepAmount("500 g", 1), "500 g");
});

test("shouldDeferRefresh waits for drags and typed text, not for an empty focused field", () => {
  assert.equal(shouldDeferRefresh({ dragging: true }), true);                       // mid-drag → wait
  assert.equal(shouldDeferRefresh({ typing: true, hasText: true }), true);          // text would be lost → wait
  assert.equal(shouldDeferRefresh({ typing: true, hasText: false }), false);        // empty add-bar → refresh
  assert.equal(shouldDeferRefresh({}), false);
  assert.equal(shouldDeferRefresh(), false);
});

test("findDuplicate ignores case, spacing and simple plurals, preferring unchecked", async () => {
  const { findDuplicate } = await import("../src/model.js");
  const items = [
    { id: 1, name: "Eggs", checked: true }, { id: 2, name: "eggs", checked: false },
    { id: 3, name: "Berries" }, { id: 4, name: "Cookie" }, { id: 5, name: "Oat  milk" },
  ];
  assert.equal(findDuplicate(items, "egg").id, 2);
  assert.equal(findDuplicate(items, "berry").id, 3);
  assert.equal(findDuplicate(items, "cookies").id, 4);
  assert.equal(findDuplicate(items, " oat milk ").id, 5);
  assert.equal(findDuplicate(items, "milk"), null);
  assert.equal(findDuplicate(items, "eggplant"), null);
});

test("mergeReorder moves only the reordered rows, within the slots they held", async () => {
  const { mergeReorder } = await import("../src/model.js");
  assert.deepEqual(mergeReorder([1, 2, 3, 4, 5], ["4", "2"]), [1, 4, 3, 2, 5]);
  assert.deepEqual(mergeReorder(["a", "b", "c"], ["c", "a", "b"]), ["c", "a", "b"]);
  assert.deepEqual(mergeReorder(["a", "b"], ["gone", "b", "a"]), ["b", "a"]);
});
