// ui.js — pure DOM render + event wiring. No Supabase here; all effects go through `handlers`.
// All user-provided text (list/item names, notes, amounts) is set via textContent / DOM APIs only —
// never interpolated into innerHTML.
import { bySortOrder, stepAmount } from "./model.js";
import { THEMES, FONTS, FONT_SIZES } from "./theme.js";
import { categoryOf, CATEGORY_ORDER } from "./category.js";
import { MEMBERS } from "../config.js";

// Shown at the bottom of Settings so the loaded version is easy to confirm after a deploy.
// KEEP IN SYNC with the SHELL constant in sw.js (bump both together on each release).
export const APP_VERSION = "v64";

// Tiny element helper. `text` is safe (textContent). Structural strings are author-controlled.
// `on` is a map of event → handler; `dataset`/`style` are shallow-assigned; any other key is an attribute.
function el(tag, opts = {}, ...kids) {
  const n = document.createElement(tag);
  const { class: cls, text, on, style, dataset, ...attrs } = opts;
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (style) Object.assign(n.style, style);
  if (dataset) Object.assign(n.dataset, dataset);
  if (on) for (const [k, v] of Object.entries(on)) n.addEventListener(k, v);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const k of kids) if (k != null) n.append(k);
  return n;
}

function itemCountLabel(n) {
  return `${n} item${n === 1 ? "" : "s"}`;
}

// Monochrome inline-SVG icons (inherit color via currentColor). Path data is
// author-controlled (no user input), so innerHTML is safe here.
const ICONS = {
  settings: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
  back: '<polyline points="15 18 9 12 15 6"></polyline>',
  undo: '<polyline points="9 14 4 9 9 4"></polyline><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"></circle><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"></circle>',
  drag: '<circle cx="9" cy="5" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="9" cy="19" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="15" cy="5" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="15" cy="19" r="1.5" fill="currentColor" stroke="none"></circle>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>',
  close: '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
};

function icon(name, size = 22) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}

// Store picker options: the household's usual stores first, then other common GTA stores.
let MY_STORES = ["No Frills", "FreshCo", "Walmart", "Real Canadian Superstore", "Food Basics"];
export const DEFAULT_MY_STORES = MY_STORES.slice();
export function setMyStores(arr) { if (Array.isArray(arr)) MY_STORES = arr.slice(); }
export function getMyStores() { return MY_STORES.slice(); }
const OTHER_STORES = ["Costco", "T&T", "Loblaws", "Metro", "Sobeys", "Longo's", "Farm Boy",
  "Fortinos", "Shoppers Drug Mart", "Adonis", "Btrust", "Bulk Barn", "Dollarama", "Whole Foods"];

// Remember whether the "Done" (checked) group is expanded. Defaults to COLLAPSED, and the
// user's choice is persisted per-device (localStorage) so it survives reloads — expand it once
// and it stays expanded; collapse it and it stays collapsed. A re-render (e.g. after adding an
// item) reads the same state, so it never springs back to the default.
let doneGroupOpen = false;
try { doneGroupOpen = localStorage.getItem("glDoneOpen") === "1"; } catch { /* private mode */ }


// Append collapsible <details> sections for pre-built groups to a container.
// With `drag`, rows reorder within their own group (a row's group comes from its name/store).
function appendGroups(listEl, groups, handlers, drag) {
  for (const grp of groups) {
    const body = el("div", { class: "store-group-body" });
    for (const item of grp.items) body.append(buildItemRow(item, handlers, { drag }));
    if (drag) enableHandleReorder(body, (ids) => handlers.onReorder(ids));
    listEl.append(el("details", { class: "store-group", open: "" },
      el("summary", { class: "store-summary" },
        el("span", { text: grp.label }),
        el("span", { class: "store-count", text: String(grp.items.length) })),
      body));
  }
}

// Group items by category (built-in dictionary) in CATEGORY_ORDER order.
function groupActiveByCategory(items) {
  const byCat = new Map();
  for (const it of items) {
    const c = categoryOf(it.name);
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c).push(it);
  }
  return CATEGORY_ORDER.filter((c) => byCat.has(c)).map((c) => ({ label: c, items: byCat.get(c) }));
}

// Group items by store for the "group by store" view. Returns ordered groups:
// the household's stores first (in MY_STORES order), then other known/custom
// stores (alphabetical), then a "No store" group last. Item order within a
// group is preserved (callers pass an already-sorted array).
function groupActiveByStore(items) {
  const byStore = new Map();
  for (const it of items) {
    const key = it.store || "";
    if (!byStore.has(key)) byStore.set(key, []);
    byStore.get(key).push(it);
  }
  const groups = [];
  for (const s of [...MY_STORES, ...OTHER_STORES]) {
    if (byStore.has(s)) { groups.push({ label: s, items: byStore.get(s) }); byStore.delete(s); }
  }
  for (const s of [...byStore.keys()].filter((k) => k !== "").sort()) {
    groups.push({ label: s, items: byStore.get(s) }); byStore.delete(s);
  }
  if (byStore.has("")) groups.push({ label: "No store", items: byStore.get("") });
  return groups;
}

// Emoji palette for lists. Tap opens a bottom sheet; picking calls onPick(emoji)
// and "Remove emoji" calls onPick(null).
// First grapheme (one emoji) of a string, so extra typed/pasted characters still yield a
// single emoji. Falls back to the trimmed value if Intl.Segmenter is unavailable.
function firstEmoji(s) {
  const t = (s || "").trim();
  if (!t) return "";
  try {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return [...seg.segment(t)][0]?.segment || t;
  } catch { return t; }
}

// Emoji picker: a text field that surfaces the device's native emoji keyboard (Gboard
// etc.) so any emoji works — no static grid. onPick(emoji) on Save; onPick(null) clears.
// Make an overlay dialog keyboard-accessible: dialog semantics on the sheet, Escape to
// close, Tab focus trapped inside, and focus returned to whatever opened it on Escape.
// (Click-outside / Cancel closes are pointer paths and just remove the overlay as before.)
function trapDialog(overlay, { label } = {}) {
  const sheet = overlay.firstElementChild || overlay;
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  if (label) sheet.setAttribute("aria-label", label);
  const opener = document.activeElement;
  const focusables = () => [...sheet.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((n) => n.offsetParent !== null);
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      overlay.remove();
      if (opener && opener.focus) opener.focus();
    } else if (e.key === "Tab") {
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  // Initial focus for button-only sheets (inputs already self-focus a beat earlier).
  setTimeout(() => {
    if (!sheet.contains(document.activeElement)) { const f = focusables(); if (f.length) f[0].focus(); }
  }, 45);
}

export function showEmojiPicker(onPick, current = null) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const overlay = el("div", { class: "emoji-overlay" });
  const input = el("input", {
    type: "text", class: "prompt-input emoji-input", maxLength: 12, value: current || "",
    placeholder: "Tap 😊 on your keyboard", "aria-label": "Emoji",
    autocomplete: "off", autocapitalize: "off",
  });
  const form = el("form", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: "Pick an emoji" }),
    input,
    el("div", { class: "prompt-actions" },
      // Remove only when there's an emoji to clear; Cancel just closes (no change).
      current ? el("button", { type: "button", class: "color-clear", text: "Remove",
        on: { click: () => { overlay.remove(); onPick(null); } } }) : null,
      el("button", { type: "button", class: "prompt-cancel", text: "Cancel",
        on: { click: () => overlay.remove() } }),
      el("button", { type: "submit", class: "prompt-save", text: "Save" })));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = firstEmoji(input.value);
    overlay.remove();
    onPick(v || null);
  });
  overlay.append(form);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: "Pick an emoji" });
  setTimeout(() => input.focus(), 30);
}

// Generic bottom-sheet menu. options = [{ label, danger?, onClick }].
export function showSheet(title, options) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const overlay = el("div", { class: "emoji-overlay" });
  const opts = el("div", { class: "sheet-options" });
  for (const o of options) {
    opts.append(el("button", {
      type: "button", class: o.danger ? "sheet-option danger" : "sheet-option", text: o.label,
      on: { click: () => { overlay.remove(); o.onClick(); } },
    }));
  }
  overlay.append(el("div", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: title }),
    opts,
    el("button", { type: "button", class: "emoji-clear", text: "Cancel", on: { click: () => overlay.remove() } })));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: title });
}

// Styled text-input dialog (replaces native prompt). onSubmit(value) on Save.
export function showPrompt(title, value, onSubmit, { placeholder = "", hint = "" } = {}) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const overlay = el("div", { class: "emoji-overlay" });
  const input = el("input", { type: "text", class: "prompt-input", value: value || "", placeholder });
  const form = el("form", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: title }),
    hint ? el("p", { class: "confirm-msg", text: hint }) : null,
    input,
    el("div", { class: "prompt-actions" },
      el("button", { type: "button", class: "prompt-cancel", text: "Cancel", on: { click: () => overlay.remove() } }),
      el("button", { type: "submit", class: "prompt-save", text: "Save" })));
  form.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value; overlay.remove(); onSubmit(v); });
  overlay.append(form);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: title });
  setTimeout(() => { input.focus(); input.select(); }, 30);
}

// Styled confirm dialog (replaces native confirm). onConfirm() on the danger action.
export function showConfirm(title, message, onConfirm, { confirmLabel = "Delete" } = {}) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const overlay = el("div", { class: "emoji-overlay" });
  overlay.append(el("div", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: title }),
    message ? el("p", { class: "confirm-msg", text: message }) : null,
    el("div", { class: "prompt-actions" },
      el("button", { type: "button", class: "prompt-cancel", text: "Cancel", on: { click: () => overlay.remove() } }),
      el("button", { type: "button", class: "prompt-save danger", text: confirmLabel,
        on: { click: () => { overlay.remove(); onConfirm(); } } }))));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: title });
}

// Inline edit: swap a display element for a text input in place. Commits on
// Enter/blur (only when changed), restores on Escape / no-change. A committing
// change triggers a re-render that replaces the whole row.
function inlineEdit(displayEl, value, commit, { placeholder = "" } = {}) {
  const orig = value == null ? "" : String(value);
  const input = el("input", { type: "text", class: "inline-input", value: orig, placeholder });
  let closed = false;
  const close = (save) => {
    if (closed) return;
    closed = true;
    if (save && input.value.trim() !== orig.trim()) commit(input.value);
    else input.replaceWith(displayEl);          // no change / cancel → restore display
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); close(true); }
    else if (e.key === "Escape") { e.preventDefault(); close(false); }
  });
  input.addEventListener("blur", () => close(true));
  displayEl.replaceWith(input);
  input.focus();
  input.select();
}

// Styled store picker (replaces the native <select>): My stores group, then Other.
function showStorePicker(current, onPick) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const overlay = el("div", { class: "emoji-overlay" });
  const body = el("div", { class: "store-picker" });
  const group = (label, stores) => {
    body.append(el("div", { class: "store-group-label", text: label }));
    for (const s of stores) {
      body.append(el("button", {
        type: "button", class: s === current ? "store-opt on" : "store-opt", text: s,
        on: { click: () => { overlay.remove(); onPick(s); } },
      }));
    }
  };
  group("My stores", MY_STORES);
  group("Other stores", OTHER_STORES);
  overlay.append(el("div", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: "Store" }),
    body,
    el("button", {
      type: "button", class: "emoji-clear", text: current ? "Remove store" : "Cancel",
      on: { click: () => { overlay.remove(); if (current) onPick(null); } },
    })));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: "Store" });
}

// Multi-select store picker for scoping a watch. selected = array of store names;
// onDone(newArray) on Done. Empty array = watch every store.
function showStoreMultiPicker(selected, onDone) {
  const prev = document.querySelector(".emoji-overlay");
  if (prev) prev.remove();
  const chosen = new Set(selected || []);
  const overlay = el("div", { class: "emoji-overlay" });
  const body = el("div", { class: "store-picker" });
  const group = (label, stores) => {
    body.append(el("div", { class: "store-group-label", text: label }));
    for (const s of stores) {
      const btn = el("button", {
        type: "button", class: chosen.has(s) ? "store-opt on" : "store-opt", text: s,
        on: {
          click: () => {
            if (chosen.has(s)) chosen.delete(s); else chosen.add(s);
            btn.className = chosen.has(s) ? "store-opt on" : "store-opt";
          },
        },
      });
      body.append(btn);
    }
  };
  group("My stores", MY_STORES);
  group("Other stores", OTHER_STORES);
  overlay.append(el("div", { class: "emoji-sheet" },
    el("div", { class: "emoji-title", text: "Stores to watch" }),
    el("p", { class: "confirm-msg", text: "Leave all off to watch every store." }),
    body,
    el("div", { class: "prompt-actions" },
      el("button", { type: "button", class: "prompt-cancel", text: "Cancel", on: { click: () => overlay.remove() } }),
      el("button", { type: "button", class: "prompt-save", text: "Done",
        on: { click: () => { overlay.remove(); onDone([...chosen]); } } }))));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  trapDialog(overlay, { label: "Stores to watch" });
}

// Drag-to-reorder via a per-row handle. Rows are the direct children of `zone`,
// each with data-id and a `.drag-handle` child. Dragging only starts from the
// handle (which has touch-action:none in CSS), so it never fights list scrolling
// or the row's swipe-to-delete. On drop, calls onReorder(idsInNewOrder) if changed.
function enableHandleReorder(zone, onReorder) {
  let dragEl = null;
  let startY = 0;            // pointer Y that maps to the dragged row's resting position
  let startOrder = [];

  const rowsWithId = () => [...zone.children].filter((c) => c.dataset && c.dataset.id);
  const settle = () => rowsWithId().forEach((r) => { r.style.transition = ""; r.style.transform = ""; });

  zone.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".drag-handle");
    if (!handle || !zone.contains(handle)) return;
    const row = handle.closest("[data-id]");
    if (!row) return;
    e.preventDefault();
    dragEl = row;
    startY = e.clientY;
    startOrder = rowsWithId().map((r) => r.dataset.id);
    row.classList.add("dragging");
    try { handle.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
    if (window.__glHaptic) window.__glHaptic(12);
  });

  zone.addEventListener("pointermove", (e) => {
    if (!dragEl) return;
    e.preventDefault();
    dragEl.style.transform = `translateY(${e.clientY - startY}px)`;

    // Which sibling should the dragged row now sit before? (null = drop at the end)
    const siblings = rowsWithId().filter((r) => r !== dragEl);
    let insertBefore = null;
    for (const r of siblings) {
      const rect = r.getBoundingClientRect();
      if (e.clientY < rect.top + rect.height / 2) { insertBefore = r; break; }
    }
    if (insertBefore === dragEl.nextElementSibling) return;   // already in place

    // FLIP: record neighbour positions, move the dragged node, then animate the
    // displaced rows from their old spot to the new one so the gap opens smoothly.
    const firstTops = new Map(siblings.map((r) => [r, r.getBoundingClientRect().top]));
    const visualTop = dragEl.getBoundingClientRect().top;     // includes the finger offset
    zone.insertBefore(dragEl, insertBefore);
    dragEl.style.transform = "";
    const layoutTop = dragEl.getBoundingClientRect().top;     // new resting position
    startY = e.clientY - (visualTop - layoutTop);             // keep it under the finger (no jump)
    dragEl.style.transform = `translateY(${e.clientY - startY}px)`;

    for (const r of siblings) {
      const delta = firstTops.get(r) - r.getBoundingClientRect().top;
      if (!delta) continue;
      r.style.transition = "none";
      r.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        r.style.transition = "transform 160ms ease";
        r.style.transform = "";
      });
    }
  });

  const finish = () => {
    if (!dragEl) return;
    dragEl.classList.remove("dragging");
    dragEl = null;
    const order = rowsWithId().map((r) => r.dataset.id);   // DOM already reflects the new order
    settle();
    if (order.join() !== startOrder.join()) onReorder(order);
  };

  zone.addEventListener("pointerup", finish);
  zone.addEventListener("pointercancel", () => {
    if (!dragEl) return;
    dragEl.classList.remove("dragging");
    dragEl = null;
    // Cancelled mid-drag: restore the original DOM order, commit nothing.
    const byId = new Map(rowsWithId().map((r) => [r.dataset.id, r]));
    startOrder.forEach((id) => { const r = byId.get(id); if (r) zone.appendChild(r); });
    settle();
  });
}

// ── Lists home ─────────────────────────────────────────────────────────────
export function renderLists(mount, lists, templates, handlers, dealInfo = null) {
  const screen = startScreen(mount, "lists");

  screen.append(el("div", { class: "bar" },
    el("h1", { text: "Our Grocery Lists" }),
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Settings",
      on: { click: () => handlers.onOpenSettings() },
    }, icon("settings"))));

  const listEl = el("div", { class: "list" });

  // Shared "Deals this week" banner (from the watcher). Both accounts see it.
  if (dealInfo && dealInfo.count) {
    listEl.append(el("button", {
      type: "button", class: "deals-card", on: { click: () => handlers.onOpenDeals() },
    },
      el("span", { class: "deals-card-title", text: "🎯 Deals this week" }),
      el("span", {
        class: "deals-card-count",
        text: dealInfo.buyNow ? `${dealInfo.count} · ${dealInfo.buyNow} to buy now` : `${dealInfo.count}`,
      })));
  }
  if (!lists.length) {
    listEl.append(el("p", { class: "muted", text: "No lists yet — create one below" }));
  } else {
    const zone = el("div", { class: "reorder-zone" });
    for (const list of bySortOrder(lists)) {
      const main = el("div", {
        class: "row-main tappable",
        on: { click: () => handlers.onOpenList(list.id) },
      });
      main.append(el("span", {
        class: "drag-handle", "aria-hidden": "true",
        on: { click: (e) => e.stopPropagation() },
      }, icon("drag", 20)));
      main.append(el("button", {
        type: "button", class: list.emoji ? "emoji-btn" : "emoji-btn placeholder",
        "aria-label": list.emoji ? "Change list emoji" : "Add list emoji", text: list.emoji || "＋",
        on: {
          click: (e) => {
            e.stopPropagation();
            showEmojiPicker((emoji) => handlers.onSetListEmoji(list.id, emoji), list.emoji);
          },
        },
      }));
      main.append(el("div", { class: "row-text" }, el("span", { class: "name", text: list.name })));

      // Watch lists show a 🎯 count ("watching N"); shopping lists show checked / total.
      if (list.is_watchlist) {
        main.append(el("span", {
          class: "count watch-count", "aria-label": "items watched",
          text: `🎯 ${list.item_count || 0}`,
        }));
      } else if (typeof list.item_count === "number" && list.item_count > 0) {
        main.append(el("span", {
          class: "count", "aria-label": "checked of total items",
          text: `${list.checked_count || 0}/${list.item_count}`,
        }));
      }

      // List actions menu (rename / duplicate / …). Stops propagation so it doesn't open the list.
      main.append(el("button", {
        type: "button", class: "icon-btn", "aria-label": "List actions",
        on: { click: (e) => { e.stopPropagation(); handlers.onListMenu(list); } },
      }, icon("more")));

      // Red delete panel (revealed by left-swipe). List deletion cascades its items → styled confirm.
      const del = el("button", {
        type: "button", class: "row-delete", text: "Delete",
        on: {
          click: () => showConfirm(`Delete "${list.name}"?`, "Its items will be removed too.",
            () => handlers.onDeleteList(list.id)),
        },
      });

      zone.append(el("div", { class: "row", dataset: { id: list.id } }, main, del));
    }
    listEl.append(zone);
    enableHandleReorder(zone, (ids) => handlers.onReorderLists(ids));
  }

  // Templates section: tap "Use" to spin up a fresh copy as a normal list.
  if (templates && templates.length) {
    const tbody = el("div", { class: "store-group-body" });
    for (const t of templates) {
      const main = el("div", { class: "row-main" },
        el("span", { class: "emoji-btn", text: t.emoji || "📋" }),
        el("div", { class: "row-text" }, el("span", { class: "name", text: t.name })),
        el("button", {
          type: "button", class: "bulk-btn", text: "Use",
          on: { click: () => handlers.onUseTemplate(t.id) },
        }));
      const del = el("button", {
        type: "button", class: "row-delete", text: "Delete",
        on: { click: () => showConfirm(`Delete template "${t.name}"?`, "", () => handlers.onDeleteList(t.id)) },
      });
      tbody.append(el("div", { class: "row", dataset: { id: t.id } }, main, del));
    }
    listEl.append(el("details", { class: "store-group", open: "" },
      el("summary", { class: "store-summary" }, el("span", { text: `Templates · ${templates.length}` })),
      tbody));
  }
  // Secondary action: create a Watches list (standing "alert me under $X" items).
  listEl.append(el("button", {
    type: "button", class: "new-watchlist-btn", text: "🎯 New watch list",
    on: {
      click: () => showPrompt("Name your watch list", "Watches", (v) => {
        const t = (v || "").trim();
        if (t) handlers.onNewWatchList(t);
      }),
    },
  }));
  screen.append(listEl);

  screen.addBar(makeAddBar("New list…", "＋ New list", {
    onSubmit: (name) => handlers.onNewList(name),
  }));
}

// ── Deals this week (shared, written by the watcher) ─────────────────────────
export function renderDeals(mount, deals, handlers) {
  mount.textContent = "";
  mount.append(el("div", { class: "bar" },
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Back",
      on: { click: () => handlers.onBack() },
    }, icon("back")),
    el("h1", { text: "Deals this week" })));

  const listEl = el("div", { class: "list" });
  if (!deals || !deals.length) {
    listEl.append(el("p", { class: "muted",
      text: "No deals yet — the watcher posts here after its weekly run (Wednesdays)." }));
  } else {
    const fmt = (p) => (p != null ? `$${Number(p).toFixed(2)}` : "");
    const suf = (d) => (d.unit ? `/${d.unit}` : "");
    // Freshness: the watcher rewrites the whole feed each run, so the newest created_at
    // is when these deals were posted. Show it (plus the flyer week, if tagged) up top.
    const stamp = deals.reduce((m, d) => (d.created_at && d.created_at > m ? d.created_at : m), "");
    const week = (deals.find((d) => d.week_label) || {}).week_label;
    if (stamp) {
      let when = stamp;
      try { when = new Date(stamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }); } catch { /* keep raw */ }
      listEl.append(el("p", { class: "deal-fresh",
        text: `Updated ${when}${week ? ` · ${week}` : ""}` }));
    }
    const dealRow = (d, hero) => {
      const meta = [];
      if (d.was_price) meta.push(`was ${fmt(d.was_price)}`);
      if (d.discount_pct != null) meta.push(`−${Math.round(d.discount_pct * 100)}%`);
      if (d.target != null) meta.push(`target ${fmt(d.target)}${suf(d)}`);
      if (d.valid_to) meta.push(`until ${d.valid_to}`);
      // Sub-line: which store, and the flyer's product name when it differs from the watch item.
      const sub = [d.merchant || "?", d.name && d.name !== d.item ? d.name : null].filter(Boolean).join(" · ");
      // Name deep-links into the Flipp flyer (item-level) when the watcher provided a URL;
      // opens the Flipp app on mobile via app-links, else the web viewer. Plain text otherwise.
      // Deal name links to the item on flipp.com (opens in the browser / in-app tab).
      const nameEl = d.flipp_url
        ? el("a", { class: "name deal-link", text: d.item, href: d.flipp_url, target: "_blank", rel: "noopener noreferrer" })
        : el("span", { class: "name", text: d.item });
      return el("div", { class: hero ? "deal-row hero" : "deal-row" },
        el("div", { class: "deal-head" },
          el("div", { class: "row-text" },
            nameEl,
            sub ? el("span", { class: "deal-sub", text: sub }) : null),
          el("span", { class: "deal-price", text: `${fmt(d.price)}${suf(d)}` })),
        meta.length ? el("div", { class: "deal-meta", text: meta.join(" · ") }) : null);
    };
    const buyNow = deals.filter((d) => d.buy_now);
    const others = deals.filter((d) => !d.buy_now);
    if (buyNow.length) {
      listEl.append(el("div", { class: "settings-label", text: "🎯 Buy now — hit your target" }));
      for (const d of buyNow) listEl.append(dealRow(d, true));
    }
    if (others.length) {
      listEl.append(el("div", { class: "settings-label", text: "On sale this week" }));
      for (const d of others) listEl.append(dealRow(d, false));
    }
  }
  mount.append(listEl);
}

// ── List detail ─────────────────────────────────────────────────────────────
export function renderListDetail(mount, list, items, handlers, view = {}, usuals = [], storeFilter = null) {
  const { group = "none", order = "manual", category = null } = view;
  const screen = startScreen(mount, `list:${list.id}`);

  screen.append(el("div", { class: "bar" },
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Back",
      on: { click: () => handlers.onBack() },
    }, icon("back")),
    el("h1", { text: list.name }),
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Undo", title: "Undo last change",
      disabled: handlers.canUndo(list.id) ? null : "",
      on: { click: () => handlers.onUndo() },
    }, icon("undo")),
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Settings",
      on: { click: () => handlers.onOpenSettings() },
    }, icon("settings"))));

  // Watch list: a distinct, simpler view — no checkboxes/steppers/clear; each row is a
  // standing "alert me under $X" watch. Same frame, watch-native rows.
  if (list.is_watchlist) {
    const watchEl = el("div", { class: "list" });
    if (!items.length) {
      watchEl.append(el("p", { class: "muted",
        text: "No watches yet — add one below and set a price to get alerted when a store hits it." }));
    } else {
      const zone = el("div", { class: "reorder-zone" });
      for (const item of bySortOrder(items)) zone.append(buildWatchRow(item, handlers));
      watchEl.append(zone);
      enableHandleReorder(zone, (ids) => handlers.onReorder(ids));
    }
    screen.append(watchEl);
    screen.addBar(makeAddBar("Add a watch…", "＋", {
      onSubmit: (name) => handlers.onAddWatchItem(name),
    }));
    return;
  }

  const listEl = el("div", { class: "list" });
  if (!items.length) {
    listEl.append(el("p", { class: "muted", text: "This list is empty — add an item below" }));
  } else {
    // Store filter (null = all stores; "" = items with no store; else a store name).
    const inStore = (i) => storeFilter == null || (storeFilter === "" ? !i.store : i.store === storeFilter);
    const present = new Set(items.map((i) => categoryOf(i.name)));
    const categories = CATEGORY_ORDER.filter((c) => present.has(c));
    const cat = present.has(category) ? category : null;   // a category that has emptied shows all
    const visible = (i) => inStore(i) && (cat == null || categoryOf(i.name) === cat);
    const active = items.filter((i) => !i.checked && visible(i));
    const done = items.filter((i) => i.checked && visible(i));
    const storesPresent = [...new Set(items.map((i) => i.store).filter(Boolean))].sort();
    const hasNoStore = items.some((i) => !i.store);

    // Controls: grouping and ordering are independent, plus a client-side filter box.
    const select = (label, value, options, onChange) => {
      const sel = el("select", { class: "sort-select", "aria-label": label },
        ...options.map(([v, text]) => el("option", { value: v, text })));
      sel.value = value;
      sel.addEventListener("change", () => onChange(sel.value));
      return sel;
    };
    const groupSel = select("Group by", group,
      [["none", "No grouping"], ["category", "By category"], ["store", "By store"]],
      (v) => handlers.onSetGroup(v));
    const orderSel = select("Order", order, [["manual", "Manual order"], ["alpha", "A–Z"]],
      (v) => handlers.onSetOrder(v));

    const filter = el("input", {
      type: "search", class: "filter-input", placeholder: "Filter items…", "aria-label": "Filter items",
    });
    filter.addEventListener("input", () => {
      const q = filter.value.trim().toLowerCase();
      for (const row of listEl.querySelectorAll(".row")) {
        row.classList.toggle("filtered-out", q !== "" && !(row.dataset.name || "").includes(q));
      }
      for (const grp of listEl.querySelectorAll(".store-group")) {
        const anyVisible = [...grp.querySelectorAll(".row")].some((r) => !r.classList.contains("filtered-out"));
        grp.classList.toggle("filtered-out", !anyVisible);
      }
    });
    listEl.append(el("div", { class: "list-controls" }, groupSel, orderSel, filter));

    // Store filter chips — only when items span 2+ store buckets. Filters to one store.
    if (storesPresent.length + (hasNoStore ? 1 : 0) >= 2) {
      const chips = el("div", { class: "store-filter" });
      const chip = (label, val) => el("button", {
        type: "button", class: storeFilter === val ? "sf-chip on" : "sf-chip", text: label,
        on: { click: () => handlers.onSetStoreFilter(val) },
      });
      chips.append(chip("All", null));
      for (const s of storesPresent) chips.append(chip(s, s));
      if (hasNoStore) chips.append(chip("No store", ""));
      listEl.append(chips);
    }

    // Category filter chips — only when items span 2+ categories. Combines with the store filter.
    if (categories.length >= 2) {
      const chips = el("div", { class: "store-filter category-filter" });
      const chip = (label, val) => el("button", {
        type: "button", class: cat === val ? "sf-chip on" : "sf-chip", text: label,
        on: { click: () => handlers.onSetCategoryFilter(val) },
      });
      chips.append(chip("All categories", null));
      for (const c of categories) chips.append(chip(c, c));
      listEl.append(chips);
    }

    // Bulk actions: check all active items / uncheck all done items.
    const bulk = el("div", { class: "bulk-actions" });
    if (active.length) {
      bulk.append(el("button", {
        type: "button", class: "bulk-btn", text: "Check all",
        on: { click: () => handlers.onCheckAll(active.map((i) => i.id)) },   // only the visible/filtered rows
      }));
    }
    if (done.length) {
      bulk.append(el("button", {
        type: "button", class: "bulk-btn", text: "Uncheck all",
        on: { click: () => handlers.onUncheckAll(done.map((i) => i.id)) },
      }));
    }
    if (bulk.children.length) listEl.append(bulk);

    // Active items: order first, then group. Manual order allows drag-to-reorder via the handle.
    const drag = order === "manual";
    const ordered = drag ? bySortOrder(active)
      : [...active].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (group === "store") {
      appendGroups(listEl, groupActiveByStore(ordered), handlers, drag);
    } else if (group === "category") {
      appendGroups(listEl, groupActiveByCategory(ordered), handlers, drag);
    } else {
      const zone = el("div", { class: "reorder-zone" });
      for (const item of ordered) zone.append(buildItemRow(item, handlers, { drag }));
      listEl.append(zone);
      if (drag) enableHandleReorder(zone, (ids) => handlers.onReorder(ids));
    }

    if (done.length) {
      // Collapsible: tap the header to show/hide checked items; tap a checked
      // item's box to un-check it back onto the list. Collapsed by default; the
      // user's expand/collapse choice is remembered across reloads (glDoneOpen).
      const body = el("div", { class: "store-group-body" });
      for (const item of done) body.append(buildItemRow(item, handlers));
      listEl.append(el("details", {
        class: "store-group done-group", open: doneGroupOpen ? "" : null,
        on: { toggle: (e) => {
          doneGroupOpen = e.currentTarget.open;
          try { localStorage.setItem("glDoneOpen", doneGroupOpen ? "1" : "0"); } catch { /* private mode */ }
        } },
      },
        el("summary", { class: "store-summary" },
          el("span", { text: `Done · ${done.length}` }),
          el("button", {
            type: "button", class: "clear-checked", text: "Clear checked",
            on: {
              click: (e) => { e.preventDefault(); e.stopPropagation(); handlers.onClearChecked(done); },
            },
          })),
        body));
    }
  }
  screen.append(listEl);

  screen.addBar(makeAddBar("Add item…", "＋", {
    withSuggest: true,
    onInput: (value) => handlers.onAddQuery(value),
    onSubmit: (name) => handlers.onAddItem(name),
  }));
}

// One swipe-to-delete row: .row → .row-main (100% wide) + .row-delete (revealed on left-swipe).
function buildItemRow(item, handlers, opts = {}) {
  // Delete is immediate + undoable (the Undo bar restores it, watch flag included),
  // so no confirm dialog is needed on a single item.
  const del = el("button", {
    type: "button", class: "row-delete", text: "Delete",
    on: { click: () => handlers.onDeleteItem(item) },
  });

  // Done row: minimal — just checkbox + struck name (+ swipe delete). Tap the box to un-check.
  if (item.checked) {
    const doneName = el("div", { class: "name-line" });
    doneName.append(el("span", { class: "name", text: item.name }));
    const doneMain = el("div", { class: "row-main" },
      el("button", {
        type: "button", class: "box on", "aria-label": "Uncheck", "aria-pressed": "true",
        on: { click: () => handlers.onToggleCheck(item) },
      }),
      el("div", { class: "row-text" }, doneName));
    return el("div", {
      class: "row done", dataset: { name: String(item.name || "").toLowerCase(), id: item.id },
    }, doneMain, del);
  }

  const main = el("div", { class: "row-main" });

  // Checkbox (left). checked ✓ is drawn solely by CSS `.box.on::after`.
  main.append(el("button", {
    type: "button", class: "box", "aria-label": "Check off", "aria-pressed": "false",
    on: { click: (e) => { e.stopPropagation(); handlers.onToggleCheck(item); } },
  }));

  // Clean content: name + a muted quantity/unit; note as a sub-line only
  // when set. Tapping this area opens the full item editor (all other fields live there).
  const nameLine = el("div", { class: "name-line" });
  nameLine.append(el("span", { class: "name", text: item.name }));
  const amt = item.amount == null ? "" : String(item.amount).trim();
  if (amt && (amt !== "1" || item.unit)) {
    nameLine.append(el("span", { class: "qty", text: [amt, item.unit].filter(Boolean).join(" ") }));
  }
  const text = el("div", { class: "row-text tappable",
    on: { click: () => handlers.onOpenItem(item) } }, nameLine);
  if (item.store) text.append(el("span", { class: "row-store", text: `🛒 ${item.store}` }));
  if (item.note) text.append(el("span", { class: "note", text: item.note }));
  main.append(text);

  // Drag handle (right) — Manual sort. aria-hidden; the accessible reorder path is
  // Move up / Move down inside the item editor sheet.
  if (opts.drag) main.append(el("span", { class: "drag-handle", "aria-hidden": "true" }, icon("drag", 20)));

  return el("div", {
    class: "row", dataset: { name: String(item.name || "").toLowerCase(), id: item.id },
  }, main, del);
}

// Full item editor (opens on tapping a row). Consolidates every field that used to clutter
// the row + the old ⋯ menu: name, quantity + unit (with steppers), note, store,
// watch-for-deals + deal price, move-to-list, delete. Cancel/Save header; all fields commit
// together via handlers.onSaveItem(item, patch). ctx (from main.js) supplies the move-to-list
// context the editor can't know: { moveTargets:[{id,label}], onMove }. Reorder is drag-only.
export function showItemEditor(item, handlers, ctx = {}) {
  document.querySelectorAll(".emoji-overlay, .editor-overlay").forEach((o) => o.remove());
  // Distinct overlay class (not .emoji-overlay) so the emoji/store sub-pickers — which remove
  // any open .emoji-overlay — stack ON TOP of the editor instead of destroying it.
  const overlay = el("div", { class: "editor-overlay" });
  const s = {
    store: item.store || null,
    watch: !!item.watch,
  };

  const nameInput = el("input", { type: "text", class: "prompt-input editor-name", value: item.name || "", "aria-label": "Item name" });

  const qtyInput = el("input", { type: "text", inputmode: "numeric", class: "editor-input editor-qty", value: (item.amount != null ? String(item.amount) : ""), placeholder: "1", "aria-label": "Quantity" });
  // Unit: dropdown of common grocery measurements + a "Custom…" option that reveals a text field.
  const UNITS = ["g", "kg", "ml", "L", "oz", "lb", "pack", "bag", "box", "can", "bottle", "jar", "bunch", "dozen", "each"];
  const curUnit = (item.unit || "").trim();
  const isCustom = !!curUnit && !UNITS.includes(curUnit);
  const unitSelect = el("select", { class: "editor-input editor-unit", "aria-label": "Unit" },
    el("option", { value: "", text: "—" }),
    ...UNITS.map((u) => el("option", { value: u, text: u })),
    el("option", { value: "__custom__", text: "Custom…" }));
  unitSelect.value = curUnit ? (isCustom ? "__custom__" : curUnit) : "";
  const unitCustom = el("input", { type: "text", class: "editor-input editor-unit-custom", value: isCustom ? curUnit : "", placeholder: "Custom unit", "aria-label": "Custom unit" });
  unitCustom.hidden = !isCustom;
  unitSelect.addEventListener("change", () => {
    const custom = unitSelect.value === "__custom__";
    unitCustom.hidden = !custom;
    if (custom) setTimeout(() => unitCustom.focus(), 0);
  });
  const dec = el("button", { type: "button", class: "step", text: "−", "aria-label": "Fewer", on: { click: () => { qtyInput.value = stepAmount(qtyInput.value.trim() || "1", -1); } } });
  const inc = el("button", { type: "button", class: "step", text: "+", "aria-label": "More", on: { click: () => { qtyInput.value = stepAmount(qtyInput.value.trim() || "0", +1); } } });

  const noteInput = el("input", { type: "text", class: "prompt-input", value: item.note || "", placeholder: "Note e.g. expiration date", "aria-label": "Note" });

  const storeBtn = el("button", {
    type: "button", class: s.store ? "store-chip set" : "store-chip", text: s.store ? `🛒 ${s.store}` : "🛒 Store", "aria-label": "Store",
    on: { click: () => showStorePicker(s.store, (v) => { s.store = v; storeBtn.textContent = v ? `🛒 ${v}` : "🛒 Store"; storeBtn.className = v ? "store-chip set" : "store-chip"; }) },
  });

  const priceInput = el("input", { type: "text", inputmode: "decimal", class: "prompt-input", value: (item.target_price != null ? String(item.target_price) : ""), placeholder: "e.g. 4.00", "aria-label": "Deal price" });
  const priceRow = el("div", { class: "editor-field" }, el("span", { class: "editor-label", text: "Alert me at or under ($)" }), priceInput);
  priceRow.hidden = !s.watch;
  const watchToggle = el("button", {
    type: "button", role: "switch", class: s.watch ? "toggle on" : "toggle", "aria-checked": String(s.watch), "aria-label": "Watch for deals",
    on: { click: () => { s.watch = !s.watch; watchToggle.className = s.watch ? "toggle on" : "toggle"; watchToggle.setAttribute("aria-checked", String(s.watch)); priceRow.hidden = !s.watch; } },
  });

  const save = () => {
    const tp = priceInput.value.trim().replace(/[^0-9.]/g, "");
    const patch = {
      name: nameInput.value.trim() || item.name,
      amount: qtyInput.value.trim() || "1",
      unit: (unitSelect.value === "__custom__" ? unitCustom.value.trim() : unitSelect.value) || null,
      note: noteInput.value.trim() || null,
      store: s.store || null,
      watch: s.watch,
      target_price: s.watch && tp && isFinite(parseFloat(tp)) ? parseFloat(tp) : null,
    };
    overlay.remove();
    handlers.onSaveItem(item, patch);
  };

  const rows = [
    el("div", { class: "editor-header" },
      el("button", { type: "button", class: "editor-cancel", text: "Cancel", on: { click: () => overlay.remove() } }),
      el("button", { type: "button", class: "editor-save", text: "Save", on: { click: save } })),
    el("div", { class: "editor-namerow" }, nameInput),
    el("div", { class: "editor-qtyrow" },
      el("div", { class: "editor-field grow" }, el("span", { class: "editor-label", text: "Quantity" }), qtyInput),
      el("div", { class: "editor-field grow" }, el("span", { class: "editor-label", text: "Unit" }), unitSelect),
      el("div", { class: "editor-steppers" }, dec, inc)),
    unitCustom,
    noteInput,
    el("div", { class: "editor-row" }, el("span", { class: "editor-label", text: "Store" }), storeBtn),
    el("div", { class: "editor-row" }, el("span", { class: "editor-label", text: "🔔 Watch for deals" }), watchToggle),
    priceRow,
  ];

  // Move to another list (if any target lists) — opens a sub-sheet.
  if (ctx.moveTargets && ctx.moveTargets.length && ctx.onMove) {
    rows.push(el("button", { type: "button", class: "editor-action", text: "Move to another list…",
      on: { click: () => { overlay.remove(); showSheet(`Move "${item.name}" to…`, ctx.moveTargets.map((t) => ({ label: t.label, onClick: () => ctx.onMove(t.id) }))); } } }));
  }
  rows.push(el("button", { type: "button", class: "signout", text: "Delete item",
    on: { click: () => { overlay.remove(); handlers.onDeleteItem(item); } } }));

  overlay.append(el("div", { class: "emoji-sheet editor-sheet" }, ...rows));
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  // Don't auto-focus the name — that pops the keyboard on open. trapDialog focuses the
  // Cancel button instead (dialog a11y) without raising the keyboard.
  trapDialog(overlay, { label: "Edit item" });
}

function splitStores(csv) {
  return (csv || "").split(",").map((s) => s.trim()).filter(Boolean);
}

// Store chip for a watch row: opens the multi-select picker; shows "All stores",
// the single store, or "N stores". Empty = watch everywhere.
function buildWatchStoresChip(item, handlers) {
  const stores = splitStores(item.watch_stores);
  const label = stores.length === 0 ? "🛒 All stores"
    : stores.length === 1 ? `🛒 ${stores[0]}`
      : `🛒 ${stores.length} stores`;
  return el("button", {
    type: "button", class: stores.length ? "store-chip set" : "store-chip",
    "aria-label": "Stores to watch", text: label,
    on: { click: () => showStoreMultiPicker(stores, (arr) => handlers.onSetWatchStores(item, arr)) },
  });
}

// A watch row: name + target-price chip + store chip. No checkbox/stepper (a watch is
// never "bought"); the ⋯ menu holds pause/resume + set price. Swipe-to-delete like other rows.
function buildWatchRow(item, handlers) {
  const del = el("button", {
    type: "button", class: "row-delete", text: "Delete",
    on: { click: () => handlers.onDeleteItem(item) },
  });
  const main = el("div", { class: "row-main" });
  main.append(el("span", { class: "drag-handle", "aria-hidden": "true" }, icon("drag", 20)));

  const wName = el("span", {
    class: item.watch ? "name" : "name paused", text: item.name,
    on: {
      click: (e) => inlineEdit(e.currentTarget, item.name, (v) => {
        const t = (v || "").trim();
        if (t && t !== item.name) handlers.onEditItem(item, t);
      }),
    },
  });
  const wNameLine = el("div", { class: "name-line" });
  wNameLine.append(wName);
  const text = el("div", { class: "row-text" }, wNameLine);

  const unitSuffix = item.target_unit ? `/${item.target_unit}` : "";
  const targetChip = el("button", {
    type: "button", class: item.target_price != null ? "target-chip set" : "target-chip",
    text: item.target_price != null ? `🎯 ≤ $${Number(item.target_price).toFixed(2)}${unitSuffix}` : "🎯 Set price",
    "aria-label": "Set deal price",
    on: {
      click: () => showPrompt("Alert me at or under ($)",
        item.target_price != null ? String(item.target_price) : "",
        (v) => handlers.onSetTargetPrice(item, v), { placeholder: "e.g. 4.00 — blank to clear" }),
    },
  });
  text.append(el("div", { class: "meta-line" }, targetChip, buildWatchStoresChip(item, handlers)));
  if (!item.watch) text.append(el("span", { class: "note", text: "paused — not alerting" }));
  main.append(text);

  main.append(el("button", {
    type: "button", class: "icon-btn", "aria-label": "Watch actions",
    on: { click: () => handlers.onWatchItemMenu(item) },
  }, icon("more")));

  return el("div", {
    class: "row", dataset: { name: String(item.name || "").toLowerCase(), id: item.id },
  }, main, del);
}

// Clear the screen for a re-render, but leave this screen's add-bar in the DOM: removing a
// focused input closes the keyboard, and it would also lose half-typed text.
function startScreen(mount, key) {
  let bar = [...mount.children].find((n) => n.classList.contains("addbar") && n.dataset.screen === key) || null;
  for (const n of [...mount.childNodes]) if (n !== bar) n.remove();
  return {
    append: (node) => mount.insertBefore(node, bar),
    addBar: (node) => {
      if (bar) return;                      // same screen: the existing bar stays
      node.dataset.screen = key;
      mount.append(node);
      bar = node;
    },
  };
}

// Sticky bottom add-bar. When `withSuggest`, embeds a persistent #suggest dropdown container
// that renderSuggestions() targets directly (so the <input> element — and its focus/caret —
// survive suggestion updates while typing).
function makeAddBar(placeholder, buttonLabel, { onSubmit, onInput, withSuggest } = {}) {
  const input = el("input", { type: "text", placeholder, "aria-label": placeholder });
  const form = el("form", { class: "addbar" });

  if (withSuggest) form.append(el("div", { id: "suggest", class: "suggest", hidden: "" }));
  form.append(input, el("button", { type: "submit", text: buttonLabel }));

  if (onInput) input.addEventListener("input", () => onInput(input.value));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    closeAddBar(input);
    onSubmit(name);
  });
  return form;
}

// After an add: empty the field, drop suggestions, and dismiss the keyboard.
function closeAddBar(input) {
  input.value = "";
  clearSuggest();
  input.blur();
}

function clearSuggest() {
  const box = document.getElementById("suggest");
  if (!box) return;
  box.textContent = "";
  box.hidden = true;
}

// ── Autocomplete suggestions ─────────────────────────────────────────────────
// Updates ONLY the #suggest dropdown node. NEVER re-renders the list/detail view,
// so the add-bar input keeps focus and caret while the user types. Empty rows clears it.
export function renderSuggestions(rows, onPick) {
  const box = document.getElementById("suggest");
  if (!box) return;
  box.textContent = "";
  if (!rows || !rows.length) {
    box.hidden = true;
    return;
  }
  for (const row of rows) {
    const item = el("button", {
      type: "button", class: "suggest-item",
      on: { click: () => { closeAddBar(box.parentElement.querySelector("input")); onPick(row); } },
    }, el("span", { class: "name", text: row.name }));
    if (row.last_amount != null && String(row.last_amount).trim() !== "") {
      item.append(el("span", { class: "count", text: String(row.last_amount) }));
    }
    box.append(item);
  }
  box.hidden = false;
}

// ── Appearance / settings ─────────────────────────────────────────────────────
// Current computed value of a CSS custom property, if it's a 6-digit hex (so a
// <input type=color> can be seeded with the active theme colour). "" otherwise.
function cssVar(name) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v : "";
  } catch { return ""; }
}

export function renderAppearance(mount, prefs, handlers) {
  mount.textContent = "";

  mount.append(el("div", { class: "bar" },
    el("button", {
      type: "button", class: "icon-btn", "aria-label": "Back",
      on: { click: () => handlers.onBack() },
    }, icon("back")),
    el("h1", { text: "Appearance" })));

  const settings = el("div", { class: "settings" });

  settings.append(el("span", { class: "settings-label", text: "Theme" }));
  const grid = el("div", { class: "swatch-grid" });
  for (const theme of THEMES) {
    // data-theme lets the swatch self-preview its own palette (var(--bg)/--ac resolve inside it).
    const swatch = el("button", {
      type: "button",
      class: theme.key === prefs.theme ? "swatch selected" : "swatch",
      dataset: { theme: theme.key },
      "aria-pressed": String(theme.key === prefs.theme),
      on: { click: () => handlers.onPickTheme(theme.key) },
    },
      el("span", { class: "swatch-name", text: theme.label }),
      el("span", { class: "swatch-chips" },
        el("span", { class: "swatch-chip" }),
        el("span", { class: "swatch-chip two" })));
    grid.append(swatch);
  }
  settings.append(grid);

  // Font family (curated set; each button previews its own face).
  settings.append(el("span", { class: "settings-label", text: "Font" }));
  const fontRow = el("div", { class: "seg-row" });
  for (const [key, f] of Object.entries(FONTS)) {
    const active = (prefs.font || "system") === key;
    fontRow.append(el("button", {
      type: "button", class: active ? "seg on" : "seg", style: { fontFamily: f.stack },
      "aria-pressed": String(active), text: f.label,
      on: { click: () => handlers.onPickFont(key) },
    }));
  }
  settings.append(fontRow);

  // Text size (a few steps; scales everything proportionally).
  settings.append(el("span", { class: "settings-label", text: "Text size" }));
  const sizeRow = el("div", { class: "seg-row" });
  const curScale = prefs.fontScale || 1;
  for (const s of FONT_SIZES) {
    const active = Math.abs(curScale - s.scale) < 0.001;
    sizeRow.append(el("button", {
      type: "button", class: active ? "seg on" : "seg", "aria-pressed": String(active), text: s.label,
      on: { click: () => handlers.onSetFontScale(s.scale) },
    }));
  }
  settings.append(sizeRow);

  // Custom colors — layered on top of the selected theme. Empty = use the theme's colour.
  settings.append(el("span", { class: "settings-label", text: "Custom colors" }));
  const colors = prefs.colors || {};
  const colorRow = (label, kind, fallbackVar) => {
    const val = colors[kind];
    const swatch = el("input", {
      type: "color", class: "color-input", value: val || cssVar(fallbackVar) || "#888888",
      "aria-label": label,
    });
    swatch.addEventListener("change", () => handlers.onSetCustomColor(kind, swatch.value));
    return el("div", { class: "color-row" },
      el("span", { class: "grow", text: label }),
      val ? el("button", {
        type: "button", class: "color-clear", text: "Reset",
        on: { click: () => handlers.onSetCustomColor(kind, null) },
      }) : null,
      swatch);
  };
  settings.append(el("div", { class: "color-edit" },
    colorRow("Accent", "ac", "--ac"),
    colorRow("Text", "tx", "--tx"),
    colorRow("Background", "bg", "--bg")));
  settings.append(el("button", {
    type: "button", class: "bulk-btn", text: "Reset customization",
    on: { click: () => handlers.onResetCustom() },
  }));

  settings.append(el("div", { class: "toggle-row" },
    el("span", { class: "label", text: "Match system light/dark" }),
    el("button", {
      type: "button",
      class: prefs.autoDark ? "toggle on" : "toggle",
      role: "switch", "aria-checked": String(!!prefs.autoDark), "aria-label": "Match system light/dark",
      on: { click: () => handlers.onToggleAutoDark(!prefs.autoDark) },
    })));

  settings.append(el("div", { class: "toggle-row" },
    el("span", { class: "label", text: "Haptic feedback" }),
    el("button", {
      type: "button",
      class: prefs.haptics ? "toggle on" : "toggle",
      role: "switch", "aria-checked": String(!!prefs.haptics), "aria-label": "Haptic feedback",
      on: { click: () => handlers.onToggleHaptics(!prefs.haptics) },
    })));

  // My stores — customize the list shown first in each item's store picker.
  settings.append(el("span", { class: "settings-label", text: "My stores" }));
  const storeEdit = el("div", { class: "store-edit" });
  for (const s of getMyStores()) {
    storeEdit.append(el("div", { class: "store-edit-row" },
      el("span", { class: "grow", text: s }),
      el("button", {
        type: "button", class: "icon-btn danger", "aria-label": `Remove ${s}`,
        on: { click: () => handlers.onSetMyStores(getMyStores().filter((x) => x !== s)) },
      }, icon("close", 18))));
  }
  const addInput = el("input", { type: "text", class: "prompt-input", placeholder: "Add a store" });
  const addForm = el("form", { class: "store-add" }, addInput,
    el("button", { type: "submit", class: "prompt-save", text: "Add" }));
  addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = addInput.value.trim();
    if (v && !getMyStores().includes(v)) handlers.onSetMyStores([...getMyStores(), v]);
  });
  storeEdit.append(addForm);
  settings.append(storeEdit);

  settings.append(el("button", {
    type: "button", class: "signout", text: "Sign out",
    on: { click: () => handlers.onSignOut() },
  }));

  settings.append(el("p", { class: "app-version", text: `Version ${APP_VERSION}` }));

  mount.append(settings);
}

// ── Undo toast ────────────────────────────────────────────────────────────────
let undoTimer = null;
export function showUndo(mount, label, onUndo) {
  // Clear any prior undo bar + timer so toasts never stack.
  if (undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
  document.querySelectorAll(".undo").forEach((n) => n.remove());

  const dismiss = () => {
    if (undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
    bar.remove();
  };

  const bar = el("div", { class: "undo" },
    el("span", {}, document.createTextNode("Deleted "),
      el("span", { class: "name", text: `‘${label}’` }),
      document.createTextNode(" — ")),
    el("button", {
      type: "button", text: "Undo",
      on: { click: () => { dismiss(); onUndo(); } },
    }));

  document.body.append(bar);
  undoTimer = setTimeout(dismiss, 5000);
}
