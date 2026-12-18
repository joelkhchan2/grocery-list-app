// List export: pure formatters (CSV / Markdown / JSON) + a browser download helper.
import { categoryOf } from "./category.js";

const COLS = [
  ["name", "Item"], ["amount", "Amount"], ["unit", "Unit"], ["category", "Category"],
  ["store", "Store"], ["note", "Note"], ["checked", "Checked"],
];

function rowOf(it) {
  return {
    name: it.name ?? "", amount: it.amount ?? "", unit: it.unit ?? "",
    category: categoryOf(it.name || ""), store: it.store ?? "", note: it.note ?? "",
    checked: !!it.checked,
  };
}

// RFC 4180 quoting, plus a leading-quote guard against spreadsheet formula injection.
function csvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(items) {
  const lines = [COLS.map(([, h]) => h).join(",")];
  for (const it of items) {
    const r = rowOf(it);
    lines.push(COLS.map(([k]) => csvCell(k === "checked" ? (r.checked ? "yes" : "no") : r[k])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

export function toMarkdown(list, items) {
  const esc = (s) => String(s ?? "").replace(/\r?\n/g, " ").replace(/([\\`*_[\]<>|])/g, "\\$1");
  const out = [`# ${esc(list.name)}`, ""];
  for (const it of items) {
    const r = rowOf(it);
    const qty = [r.amount, r.unit].filter(Boolean).join(" ");
    const extra = [r.store && `@ ${esc(r.store)}`, r.note && `(${esc(r.note)})`].filter(Boolean).join(" ");
    out.push(`- [${r.checked ? "x" : " "}] ${esc(r.name)}${qty ? ` — ${esc(qty)}` : ""}${extra ? ` ${extra}` : ""}`);
  }
  return out.join("\n") + "\n";
}

export function toJson(list, items) {
  return JSON.stringify({
    name: list.name, exported_at: new Date().toISOString(),
    items: items.map(rowOf),
  }, null, 2) + "\n";
}

export const FORMATS = {
  csv: { label: "CSV (.csv)", mime: "text/csv;charset=utf-8", build: (l, i) => toCsv(i) },
  md: { label: "Markdown (.md)", mime: "text/markdown;charset=utf-8", build: toMarkdown },
  json: { label: "JSON (.json)", mime: "application/json", build: toJson },
};

export function exportFilename(listName, ext) {
  const base = String(listName || "list").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "list";
  return `${base}.${ext}`;
}

export function downloadList(list, items, fmt) {
  const f = FORMATS[fmt];
  // BOM so Excel reads UTF-8 CSV correctly.
  const body = (fmt === "csv" ? "\uFEFF" : "") + f.build(list, items);
  const url = URL.createObjectURL(new Blob([body], { type: f.mime }));
  const a = document.createElement("a");
  a.href = url; a.download = exportFilename(list.name, fmt);
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
