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

// Plain text for pasting into a message/note: items grouped by category (in order of first
// appearance), ticked items collected under "In cart". No markup, so it reads the same anywhere.
export function toText(list, items) {
  const line = (r) => {
    const qty = [r.amount, r.unit].filter(Boolean).join(" ");
    return `- ${r.name}${qty ? ` — ${qty}` : ""}${r.store ? ` @ ${r.store}` : ""}${r.note ? ` (${r.note})` : ""}`
      .replace(/\s*\r?\n\s*/g, " ");
  };
  const groups = new Map();
  const done = [];
  for (const it of items) {
    const r = rowOf(it);
    if (r.checked) { done.push(r); continue; }
    if (!groups.has(r.category)) groups.set(r.category, []);
    groups.get(r.category).push(r);
  }
  const out = [String(list.name ?? "").trim() || "Grocery list"];
  for (const [cat, rows] of groups) out.push("", cat, ...rows.map(line));
  if (done.length) out.push("", "In cart", ...done.map(line));
  if (!groups.size && !done.length) out.push("", "(empty)");
  return out.join("\n") + "\n";
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch { /* insecure context / permission denied: fall back below */ }
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.append(ta); ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("clipboard unavailable");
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
