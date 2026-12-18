import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv, toMarkdown, toJson, exportFilename } from "../src/export.js";

const items = [
  { name: 'Milk, "whole"', amount: "2", unit: "L", note: "organic", store: "Aldi", checked: false },
  { name: "=SUM(A1)", amount: "1", checked: true },
];
test("csv quotes, escapes, and neutralises formulas", () => {
  const csv = toCsv(items).split("\r\n");
  assert.equal(csv[0], "Item,Amount,Unit,Category,Store,Note,Checked");
  assert.match(csv[1], /^"Milk, ""whole""",2,L,[^,]*,Aldi,organic,no$/);
  assert.ok(csv[2].startsWith("'=SUM(A1),1,"));
});
test("markdown renders checkbox list", () => {
  const md = toMarkdown({ name: "Weekly" }, items);
  assert.match(md, /^# Weekly\n\n- \[ \] Milk, "whole" — 2 L @ Aldi \(organic\)\n- \[x\] =SUM\(A1\) — 1\n$/);
});
test("json is valid and complete", () => {
  const j = JSON.parse(toJson({ name: "Weekly" }, items));
  assert.equal(j.name, "Weekly");
  assert.equal(j.items.length, 2);
  assert.equal(j.items[1].checked, true);
});
test("filename is sanitised", () => assert.equal(exportFilename("Costco/Trip #1", "csv"), "Costco-Trip-1.csv"));

import { toText } from "../src/export.js";
test("text groups by category, collects ticked under In cart, stays plain", () => {
  const t = toText({ name: "Weekly" }, [
    { name: "Milk", amount: "2", unit: "L", store: "Aldi", note: "organic", checked: false },
    { name: "Bread", amount: "1", checked: true },
  ]);
  assert.match(t, /^Weekly\n\n[^\n]+\n- Milk — 2 L @ Aldi \(organic\)\n\nIn cart\n- Bread — 1\n$/);
  assert.equal(toText({ name: "X" }, []), "X\n\n(empty)\n");
});
