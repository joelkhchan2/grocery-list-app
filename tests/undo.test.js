import { test } from "node:test";
import assert from "node:assert/strict";
import { createUndo } from "../src/undo.js";

test("latest action wins, is scoped to its list, and runs once", () => {
  const u = createUndo();
  u.record("a", () => 1);
  u.record("a", () => 2);
  assert.ok(u.has("a"));
  assert.ok(!u.has("b"));
  assert.equal(u.take()(), 2);
  assert.equal(u.take(), null);
  assert.ok(!u.has("a"));
});

test("a slow write does not displace a later action", () => {
  const u = createUndo();
  const order = u.reserve();            // add tapped
  u.record("a", () => "check");         // check-off tapped while the add is in flight
  u.record("a", () => "add", order);    // add returns
  assert.equal(u.take()(), "check");
});

test("an older entry can still be claimed directly, once", () => {
  const u = createUndo();
  const del = u.record("a", () => "restore");
  u.record("a", () => "add");
  assert.equal(u.take(del)(), "restore");
  assert.equal(u.take(del), null);
  assert.ok(u.has("a"));
});
