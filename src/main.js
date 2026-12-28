import { getClient } from "./supabase.js";
import { currentSession, signIn, signOut, renderSignIn } from "./auth.js";
import * as db from "./db.js";
import { FORMATS, downloadList, toText, copyText } from "./export.js";
import { renderLists, renderListDetail, renderDeals, renderSuggestions, renderAppearance, showUndo, showSheet, showPrompt, showItemEditor, setMyStores } from "./ui.js";
import { loadPrefs, savePrefs, applyTheme, applyCustom, resolveActive } from "./theme.js";
import { isSelfEcho, selfEchoKey, bySortOrder, shouldDeferRefresh, findDuplicate, sameItemName, mergeReorder } from "./model.js";
import { createUndo } from "./undo.js";

const app = document.getElementById("app");
const statusEl = document.getElementById("status");
const client = getClient();
const pending = new Set();          // REAL row ids of in-flight local mutations (self-echo suppression)
let state = { view: "lists", listId: null };
let lastLists = [];                 // most recent fetchLists result (for move-target + list menus)
let lastItems = [];                 // most recent list-detail items (also the optimistic in-memory copy)
let lastUsuals = [];                // cached "your usuals" so an optimistic re-render needs no fetch
let storeFilter = null;             // transient: filter list detail to one store (null = all)
let realtimeTimer = null;           // debounce for realtime-driven refreshes
let realtimeOn = false;             // true once subscribeRealtime() has run (i.e. we're signed in)
let everSubscribed = false;         // lets a RE-join (vs. the first) trigger a catch-up refetch
let netListenersBound = false;      // guards against re-adding window online/offline listeners on re-boot
let navState = { view: "lists", listId: null };  // mirrors the current screen for history/back sync

// TEMP: realtime debug logging. Logs channel status + every incoming change event to the
// console so we can tell "socket never connected" from "connected but no events" (publication/RLS).
// Flip to false (or delete) once live sync is confirmed working. Can also toggle at runtime with
// `localStorage.rtDebug = "1"` / `delete localStorage.rtDebug`.
const RT_DEBUG = true || localStorage.getItem("rtDebug") === "1";

// Theme: apply saved prefs immediately (index.html already set data-theme pre-paint to avoid a flash;
// this keeps the JS state in sync and reacts to system dark-mode changes when auto-dark is on).
let prefs = loadPrefs();
const mq = matchMedia("(prefers-color-scheme: dark)");
applyTheme(resolveActive(prefs.theme, prefs.autoDark, mq.matches));
applyCustom(prefs);
mq.addEventListener("change", () => {
  if (prefs.autoDark) applyTheme(resolveActive(prefs.theme, prefs.autoDark, mq.matches));
});

let addQueryTimer = null;           // debounce for autocomplete queries
let groupMode = "none";             // per-device list grouping: none | category | store
let orderMode = "manual";           // per-device order within that: manual | alpha
let categoryFilter = null;          // transient: filter list detail to one category (null = all)
try {
  const old = localStorage.getItem("glSort");   // pre-v64 single "sort" setting
  groupMode = localStorage.getItem("glGroup") || (old === "category" || old === "store" ? old : "none");
  orderMode = localStorage.getItem("glOrder") || (old === "alpha" ? "alpha" : "manual");
} catch { /* private mode */ }
const listView = () => ({ group: groupMode, order: orderMode, category: categoryFilter });
let haptics = true;                 // per-device: vibrate on check / drag (where supported)
try { haptics = localStorage.getItem("glHaptics") !== "0"; } catch { /* private mode */ }
try { const s = localStorage.getItem("glMyStores"); if (s) setMyStores(JSON.parse(s)); } catch { /* private mode */ }

function haptic(ms = 10) {
  if (haptics && typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(ms);
}
// Expose so the UI layer can buzz on drag-grab / check without importing main.
window.__glHaptic = haptic;

const OFFLINE_MSG = "You're offline — changes won't be saved until you reconnect.";
let offline = typeof navigator !== "undefined" && navigator.onLine === false;
let statusTimer = null;

function paintStatus(msg, warn) {
  if (!statusEl) return;
  statusEl.textContent = msg || "";
  statusEl.hidden = !msg;
  statusEl.classList.toggle("warn", !!warn && !!msg);
}

// Transient toast (save errors, etc.). Auto-hides after 4s; when it clears, we fall back
// to the persistent offline banner if the device is still offline.
function setStatus(msg) {
  clearTimeout(statusTimer);
  paintStatus(msg, false);
  if (msg) statusTimer = setTimeout(() => paintStatus(offline ? OFFLINE_MSG : "", offline), 4000);
}

// Persistent offline state. When offline, writes hit Supabase directly and fail, so we set
// expectations up front with a standing banner rather than a transient one.
function setOffline(v) {
  offline = !!v;
  clearTimeout(statusTimer);        // offline state overrides any lingering transient toast
  paintStatus(offline ? OFFLINE_MSG : "", offline);
}

// Register the returned rows' id@updated_at so the write's OWN realtime echo is suppressed
// (a partner's later edit to the same row has a different updated_at and still refreshes).
function markSelfEcho(rows) {
  const keys = [].concat(rows || []).filter(Boolean).map(selfEchoKey);
  keys.forEach(k => pending.add(k));
  setTimeout(() => keys.forEach(k => pending.delete(k)), 4000);   // realtime echo arrival window
}

// Retry a write once on a transient/network failure (brief mobile blip, latency spike) — but
// NOT on real server errors (RLS, constraint, validation), which carry a PostgREST code and
// should surface immediately. Bails instantly when actually offline. One retry keeps the
// "response lost after the row was written" duplicate-insert window small.
async function attempt(fn, tries = 2) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) {
      last = e;
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      if (i === tries - 1 || !online) throw last;
      const msg = String((e && e.message) || "");
      const code = e && (e.code || e.status);
      // Expired/invalid auth token — the real cause of intermittent "couldn't save": a mobile PWA
      // suspends in the background, the token refresh timer doesn't fire, so the first write after
      // resuming goes out with a stale JWT (401). Refresh the session and retry transparently.
      if (code === 401 || code === "PGRST301" || /jwt|token|expired|unauthorized/i.test(msg)) {
        try { await client.auth.refreshSession(); } catch { throw last; }
        continue;
      }
      // Transient network blip (no server code): brief backoff, then retry.
      if (!code && /fetch|network|load failed|timeout|connection|econn/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
        continue;
      }
      throw last;   // real server error (RLS, constraint, validation) — surface immediately
    }
  }
  throw last;
}

// Surface a write failure: offline → the standing banner; otherwise a transient toast.
function reportWriteError() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) setOffline(true);
  else setStatus("Couldn't save — check your connection.");
}

// Foreground write: run it (with retry), then refresh from the server. Use for mutations
// whose result the UI can't cheaply predict (add, rename, move, reorder, list ops).
async function mutate(fn) {
  try {
    markSelfEcho(await attempt(fn));
    await refresh();
  } catch (e) {
    reportWriteError();
    try { await refresh(); } catch {}                // revert optimistic view to server truth
  }
}

// Background write: the caller already updated in-memory state + re-rendered optimistically
// (instant), so on success we do NOT refetch; on failure we refetch to roll back.
async function mutateBg(fn) {
  try {
    markSelfEcho(await attempt(fn));
  } catch (e) {
    reportWriteError();
    try { await refresh(); } catch {}
  }
}

// Re-render the current view from the IN-MEMORY copies (no network) — for optimistic updates.
function renderFromMemory() {
  if (state.view !== "detail") return;
  const list = lastLists.find(l => l.id === state.listId);
  if (list) renderListDetail(app, list, lastItems, handlers, listView(), lastUsuals, storeFilter);
}

async function doRender() {
  if (state.view === "settings") {
    renderAppearance(app, { ...prefs, haptics }, handlers);   // no data fetch needed
    return;
  }
  if (state.view === "deals") {
    const deals = await db.fetchDeals(client).catch(() => []);
    renderDeals(app, deals, handlers);
    return;
  }
  if (state.view === "lists") {
    const [lists, deals] = await Promise.all([
      db.fetchLists(client),
      db.fetchDeals(client).catch(() => []),
    ]);
    lastLists = lists;
    const dealInfo = { count: deals.length, buyNow: deals.filter((d) => d.buy_now).length };
    renderLists(app, lists.filter(l => !l.is_template), lists.filter(l => l.is_template), handlers, dealInfo);
  } else {
    // Fetch lists, this list's items, and usuals in parallel (listId is already known).
    const [lists, items, usuals] = await Promise.all([
      db.fetchLists(client),
      db.fetchItems(client, state.listId),
      db.topItems(client).catch(() => []),
    ]);
    lastLists = lists;
    const list = lists.find(l => l.id === state.listId);
    if (!list) { state = { view: "lists", listId: null }; return doRender(); }
    lastItems = items;
    lastUsuals = usuals;
    renderListDetail(app, list, lastItems, handlers, listView(), lastUsuals, storeFilter);
  }
}

// Full refresh = fetch + render, preserving scroll position so a re-render doesn't snap to top.
// (The add-bar itself survives re-renders — see startScreen in ui.js.)
async function refresh() {
  const y = window.scrollY;
  const prevView = state.view;
  await doRender();
  if (state.view === prevView) window.scrollTo(0, y);
}

// Don't clobber typed text or an in-progress drag with a realtime refresh. An EMPTY focused
// input (e.g. a tapped but untouched add-bar) doesn't count — see shouldDeferRefresh.
function isBusy() {
  const a = document.activeElement;
  const typing = !!a && app.contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA");
  return shouldDeferRefresh({
    dragging: !!document.querySelector(".row.dragging"),
    typing,
    hasText: typing && !!String(a.value || "").trim(),
  });
}
// Coalesce bursts of realtime events (e.g. the weekly ~40-row deals rewrite) into one refresh,
// and hold off while the user is mid-edit/drag.
function scheduleRefresh() {
  clearTimeout(realtimeTimer);
  realtimeTimer = setTimeout(() => {
    if (isBusy()) { scheduleRefresh(); return; }
    refresh();
  }, 300);
}

// Navigate to a screen and record it in browser history, so the Pixel/OS back button (and
// the in-app back button, via history.back()) step back one screen instead of exiting the app.
function pushView(view, listId = null) {
  navState = { view, listId };
  state = { view, listId };
  try { history.pushState({ gl: navState }, ""); } catch { /* history unavailable */ }
  refresh();
}

// Non-drag reorder fallback for action-sheet menus: given the id being moved, the
// current ordered id list, and an apply(newIds) callback, returns Move up/down options
// (omitting the one that isn't possible at an end). Keeps the drag handle and the menu
// in sync — same reorder path (apply) either way.
function moveOpts(id, orderedIds, apply) {
  const idx = orderedIds.indexOf(id);
  const opts = [];
  if (idx > 0) opts.push({ label: "⬆ Move up", onClick: () => {
    const a = orderedIds.slice(); [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; apply(a);
  } });
  if (idx >= 0 && idx < orderedIds.length - 1) opts.push({ label: "⬇ Move down", onClick: () => {
    const a = orderedIds.slice(); [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; apply(a);
  } });
  return opts;
}

const undo = createUndo();

// Run a claimed undo (no-op if the entry was already used).
function runUndo(entry) {
  const run = undo.take(entry);
  if (!run) return;
  document.querySelector(".undo")?.remove();          // its delete may be what was just undone
  renderFromMemory();                                 // grey the button out straight away
  return mutate(run);
}

// Add an item and remember how to take it back.
function addWithUndo(fields, patch) {
  const listId = state.listId;
  const order = undo.reserve();
  return mutate(async () => {
    let row = await db.addItem(client, listId, fields);
    undo.record(listId, () => db.deleteItem(client, row.id), order);
    if (patch) row = await db.updateItem(client, row.id, patch);
    return row;
  });
}

// Scroll to a row and flash it, so "already on the list" shows which one.
function pointTo(id) {
  const row = app.querySelector(`.row[data-id="${id}"]`);
  if (!row) return;                                   // hidden by a store filter, or in a closed group
  row.scrollIntoView({ block: "center" });
  row.classList.add("flash");
  setTimeout(() => row.classList.remove("flash"), 1500);
}

const adding = [];                                    // adds still in flight: [{ listId, name }]

// Add an item unless the list already has it: an open one is pointed out, a checked one is
// put back on the list (keeping its amount, note and store).
async function addOnce(fields, patch) {
  const listId = state.listId;
  const dupe = findDuplicate(lastItems.filter((i) => i.list_id === listId), fields.name);
  if (dupe) {
    if (dupe.checked && !patch) {                     // patch = watch list, which has no checkboxes
      handlers.onToggleCheck(dupe);
      setStatus(`Put “${dupe.name}” back on the list.`);
    } else {
      setStatus(`“${dupe.name}” is already on the list.`);
    }
    pointTo(dupe.id);
    return;
  }
  if (adding.some((a) => a.listId === listId && sameItemName(a.name, fields.name))) return;
  const entry = { listId, name: fields.name };
  adding.push(entry);
  try { await addWithUndo(fields, patch); }
  finally { adding.splice(adding.indexOf(entry), 1); }
}

// Check all / Uncheck all: every id passed had the opposite state, so undo flips them back.
function setChecked(ids, checked) {
  undo.record(state.listId, () => db.checkItems(client, ids, !checked));
  return mutate(() => db.checkItems(client, ids, checked));
}

const handlers = {
  canUndo: (listId) => undo.has(listId),
  onUndo: () => runUndo(),
  onOpenList: (id) => { storeFilter = null; categoryFilter = null; pushView("detail", id); },
  onSetStoreFilter: (v) => { storeFilter = v; refresh(); },
  onSetCategoryFilter: (v) => { categoryFilter = v; refresh(); },
  onOpenSettings: () => pushView("settings"),
  onOpenDeals: () => pushView("deals"),
  onBack: () => { try { history.back(); } catch { state = { view: "lists", listId: null }; refresh(); } },
  onNewList: (name) => mutate(() => db.createList(client, { name })),
  onRenameList: (id, name) => mutate(() => db.renameList(client, id, name), [id]),
  onDeleteList: (id) => mutate(() => db.deleteList(client, id), [id]),
  onAddItem: (name) => {
    clearTimeout(addQueryTimer);
    addOnce({ name, amount: "1", note: null });
  },
  onNewWatchList: (name) => mutate(() => db.createList(client, { name, is_watchlist: true })),
  onAddWatchItem: (name) => {
    const n = (name || "").trim();
    if (!n) return;
    // A watch-list item is a standing watch: create it, then flag watch=true so it feeds the watcher.
    addOnce({ name: n, amount: "1", note: null }, { watch: true });
  },
  onToggleCheck: (it) => {
    haptic(8);
    const next = !it.checked;
    undo.record(state.listId, () => db.updateItem(client, it.id, { checked: !next }));
    const t = lastItems.find(i => i.id === it.id);
    if (t) { t.checked = next; const y = window.scrollY; renderFromMemory(); window.scrollTo(0, y); }  // instant
    return mutateBg(() => db.updateItem(client, it.id, { checked: next }));
  },
  onToggleWatch: (it) => mutate(() => db.updateItem(client, it.id, { watch: !it.watch }), [it.id]),
  onAmount: (it, amount) => {
    const t = lastItems.find(i => i.id === it.id);
    if (t) { t.amount = amount; const y = window.scrollY; renderFromMemory(); window.scrollTo(0, y); }  // instant
    return mutateBg(() => db.updateItem(client, it.id, { amount }));
  },
  onEditAmount: (it, amount) => mutate(() => db.updateItem(client, it.id, { amount }), [it.id]),
  onEditItem: (it, name) => mutate(() => db.updateItem(client, it.id, { name }), [it.id]),
  onEditNote: (it, note) => mutate(() => db.updateItem(client, it.id, { note }), [it.id]),
  onSetStore: (it, store) => mutate(() => db.updateItem(client, it.id, { store }), [it.id]),
  onSetTargetPrice: (it, raw) => {
    const s = (raw || "").trim();
    if (s === "") return mutate(() => db.updateItem(client, it.id, { target_price: null }), [it.id]);
    const n = parseFloat(s.replace(/[^0-9.]/g, ""));
    if (!isFinite(n) || n <= 0) { setStatus("Enter a price like 4.00"); return; }
    // A target implies you want the deal watched — turn on 🔔 alongside it.
    return mutate(() => db.updateItem(client, it.id, { target_price: n, watch: true }), [it.id]);
  },
  onSetListEmoji: (id, emoji) => mutate(() => db.updateList(client, id, { emoji }), [id]),
  onSetGroup: (mode) => {
    groupMode = mode;
    try { localStorage.setItem("glGroup", mode); } catch { /* private mode */ }
    refresh();
  },
  onSetOrder: (mode) => {
    orderMode = mode;
    try { localStorage.setItem("glOrder", mode); } catch { /* private mode */ }
    refresh();
  },
  // Tap a row → open the full editor. main.js supplies the move-to-list targets the editor
  // can't know; reorder is drag-only (no keyboard fallback needed here).
  onOpenItem: (it) => {
    showItemEditor(it, handlers, {
      moveTargets: lastLists.filter((l) => l.id !== state.listId && !l.is_template)
        .map((l) => ({ id: l.id, label: (l.emoji ? l.emoji + " " : "") + l.name })),
      onMove: (listId) => handlers.onMoveItem(it, listId),
    });
  },
  // Editor commits every field at once (name, emoji, amount, unit, note, store, watch, target).
  onSaveItem: (it, patch) => mutate(() => db.updateItem(client, it.id, patch), [it.id]),
  onDeleteItem: (it) => {
    const entry = undo.record(state.listId, () => db.reinsertItem(client, it));
    mutate(() => db.deleteItem(client, it.id), [it.id]);
    // reinsertItem (not addItem) preserves watch/checked/sort_order so an undone watch still feeds the watcher.
    showUndo(document.body, it.name, () => runUndo(entry));
  },
  onClearChecked: (items) => {
    // `items` is the currently VISIBLE set (store-filtered by the caller). Only checked,
    // non-watch items are removed; offer a batch Undo.
    const removable = items.filter((i) => i.checked && !i.watch);
    if (!removable.length) return;
    const entry = undo.record(state.listId, () => db.reinsertItems(client, removable));
    mutate(() => db.clearChecked(client, items), removable.map((i) => i.id));
    showUndo(document.body, `${removable.length} item${removable.length === 1 ? "" : "s"}`,
      () => runUndo(entry));
  },
  onCheckAll: (ids) => setChecked(ids, true),
  onUncheckAll: (ids) => setChecked(ids, false),
  // `ids` may be just one group or a filtered view, so fold it into the whole list's order.
  onReorder: (ids) => {
    const full = mergeReorder(bySortOrder(lastItems).map((i) => i.id), ids);
    full.forEach((id, n) => { const t = lastItems.find((i) => i.id === id); if (t) t.sort_order = n; });
    return mutate(() => db.reorderItems(client, full));
  },
  onReorderLists: (ids) => mutate(() => db.reorderLists(client, ids), ids),
  onMoveItem: (it, listId) => {
    undo.clear();                                     // undoing an earlier add would delete it over there
    return mutate(() => db.moveItem(client, it.id, listId), [it.id]);
  },
  onDuplicateList: (id) => mutate(() => db.duplicateList(client, id)),
  onSaveTemplate: (id) => mutate(() => db.saveAsTemplate(client, id)),
  onUseTemplate: (id) => mutate(() => db.useTemplate(client, id)),
  onItemMenu: (it) => {
    const opts = [{
      label: it.watch ? "Stop watching for deals" : "🔔 Watch for deals",
      onClick: () => handlers.onToggleWatch(it),
    }, {
      label: it.target_price != null
        ? `🎯 Deal price: $${Number(it.target_price).toFixed(2)} (edit)`
        : "🎯 Set deal price",
      onClick: () => showPrompt("Alert me at or under ($)",
        it.target_price != null ? String(it.target_price) : "",
        (v) => handlers.onSetTargetPrice(it, v), { placeholder: "e.g. 4.00 — blank to clear" }),
    }];
    const targets = lastLists.filter((l) => l.id !== state.listId && !l.is_template);
    if (targets.length) {
      opts.push({
        label: "Move to another list…",
        onClick: () => showSheet(`Move "${it.name}" to…`, targets.map((l) => ({
          label: (l.emoji ? l.emoji + " " : "") + l.name,
          onClick: () => handlers.onMoveItem(it, l.id),
        }))),
      });
    }
    if (orderMode === "manual") {
      const ids = bySortOrder(lastItems.filter((i) => !i.checked)).map((i) => i.id);
      opts.push(...moveOpts(it.id, ids, handlers.onReorder));
    }
    showSheet(it.name, opts);
  },
  onWatchItemMenu: (it) => {
    const opts = [
      { label: it.watch ? "⏸ Pause alerts" : "▶ Resume alerts", onClick: () => handlers.onToggleWatch(it) },
      { label: it.target_price != null
          ? `🎯 Deal price: $${Number(it.target_price).toFixed(2)} (edit)`
          : "🎯 Set deal price",
        onClick: async () => {
          const s = await db.priceStats(client, it.name).catch(() => null);
          const u = s && s.unit ? "/" + s.unit : "";
          const hint = s
            ? `Seen as low as $${s.min.toFixed(2)}${u} · median $${s.median.toFixed(2)}${u} over ${s.count} week${s.count === 1 ? "" : "s"}`
            : "No price history yet — the watcher logs prices each week.";
          showPrompt("Alert me at or under ($)",
            it.target_price != null ? String(it.target_price) : "",
            (v) => handlers.onSetTargetPrice(it, v), { placeholder: "e.g. 4.00 — blank to clear", hint });
        } },
      { label: it.target_unit ? `📏 Price is per ${it.target_unit}` : "📏 Price is flat (per package)",
        onClick: () => showSheet("Price is per…", [
          { label: "Flat price (per package)", onClick: () => handlers.onSetTargetUnit(it, null) },
          { label: "per lb", onClick: () => handlers.onSetTargetUnit(it, "lb") },
          { label: "per kg", onClick: () => handlers.onSetTargetUnit(it, "kg") },
          { label: "per 100g", onClick: () => handlers.onSetTargetUnit(it, "100g") },
          { label: "each", onClick: () => handlers.onSetTargetUnit(it, "ea") },
        ]) },
      { label: it.match_keywords ? `🔤 Match words: ${it.match_keywords}` : "🔤 Match words (advanced)",
        onClick: () => showPrompt("Match words (comma-separated; blank = use the item name)",
          it.match_keywords || "",
          (v) => handlers.onSetMatchKeywords(it, v), { placeholder: "e.g. dempster bread, dempsters bread" }) },
      { label: it.negative_keywords ? `🚫 Exclude words: ${it.negative_keywords}` : "🚫 Exclude words (advanced)",
        onClick: () => showPrompt("Exclude words (comma-separated; a deal is skipped if it contains one)",
          it.negative_keywords || "",
          (v) => handlers.onSetExcludeKeywords(it, v), { placeholder: "e.g. hamburger, hot dog, bagel" }) },
    ];
    if (orderMode === "manual") {
      const ids = bySortOrder(lastItems.filter((i) => !i.checked)).map((i) => i.id);
      opts.push(...moveOpts(it.id, ids, handlers.onReorder));
    }
    showSheet(it.name, opts);
  },
  onSetWatchStores: (it, arr) => mutate(() => db.updateItem(client, it.id, { watch_stores: (arr && arr.length) ? arr.join(", ") : null }), [it.id]),
  onSetTargetUnit: (it, unit) => mutate(() => db.updateItem(client, it.id, { target_unit: unit || null }), [it.id]),
  onSetMatchKeywords: (it, v) => mutate(() => db.updateItem(client, it.id, { match_keywords: (v || "").trim() || null }), [it.id]),
  onSetExcludeKeywords: (it, v) => mutate(() => db.updateItem(client, it.id, { negative_keywords: (v || "").trim() || null }), [it.id]),
  onExportList: (list) => {
    const copy = {
      label: "Copy to clipboard (text)",
      onClick: async () => {
        try {
          const items = bySortOrder(await db.fetchItems(client, list.id));
          await copyText(toText(list, items));
          setStatus("List copied to clipboard");
        } catch (e) { setStatus("Copy failed: " + (e.message || e)); }
      },
    };
    showSheet(`Export "${list.name}"`, [copy, ...Object.entries(FORMATS).map(([fmt, f]) => ({
      label: f.label,
      onClick: async () => {
        try {
          const items = bySortOrder(await db.fetchItems(client, list.id));
          downloadList(list, items, fmt);
        } catch (e) { setStatus("Export failed: " + (e.message || e)); }
      },
    }))]);
  },
  onListMenu: (list) => {
    const opts = [
      { label: "Rename list", onClick: () => showPrompt("Rename list", list.name, (v) => {
          const t = (v || "").trim();
          if (t && t !== list.name) handlers.onRenameList(list.id, t);
        }) },
      { label: "Duplicate list", onClick: () => handlers.onDuplicateList(list.id) },
      { label: "Save as template", onClick: () => handlers.onSaveTemplate(list.id) },
      { label: "Export…", onClick: () => handlers.onExportList(list) },
    ];
    // Reorder fallback for lists (drag handle is the primary path). Lists are always
    // manually ordered, so this isn't gated on sortMode.
    if (!list.is_template) {
      const ids = lastLists.filter((l) => !l.is_template).map((l) => l.id);
      opts.push(...moveOpts(list.id, ids, handlers.onReorderLists));
    }
    showSheet(list.name, opts);
  },
  onToggleHaptics: (bool) => {
    haptics = bool;
    try { localStorage.setItem("glHaptics", bool ? "1" : "0"); } catch { /* private mode */ }
    if (bool) haptic(12);
    refresh();
  },
  onSetMyStores: (arr) => {
    setMyStores(arr);
    try { localStorage.setItem("glMyStores", JSON.stringify(arr)); } catch { /* private mode */ }
    refresh();
  },
  // Autocomplete: debounced history lookup that updates ONLY the #suggest dropdown.
  // Must NOT call refresh()/renderListDetail — that would rebuild the add-bar input and drop focus/caret.
  onAddQuery: (text) => {
    clearTimeout(addQueryTimer);
    addQueryTimer = setTimeout(async () => {
      const rows = await db.recentItems(client, text);
      renderSuggestions(rows, handlers.onPickSuggestion);
    }, 200);
  },
  onPickSuggestion: (row) => {
    clearTimeout(addQueryTimer);
    addOnce({ name: row.name, amount: row.last_amount || "1", note: row.last_note || null });
  },
  onPickTheme: (key) => {
    prefs = { ...prefs, theme: key };
    savePrefs(prefs);
    applyTheme(resolveActive(prefs.theme, prefs.autoDark, mq.matches));
    refresh();                                        // re-render settings so the selected swatch updates
  },
  onToggleAutoDark: (bool) => {
    prefs = { ...prefs, autoDark: bool };
    savePrefs(prefs);
    applyTheme(resolveActive(prefs.theme, prefs.autoDark, mq.matches));
    refresh();
  },
  onPickFont: (key) => {
    prefs = { ...prefs, font: key };
    savePrefs(prefs); applyCustom(prefs); refresh();
  },
  onSetFontScale: (scale) => {
    prefs = { ...prefs, fontScale: scale };
    savePrefs(prefs); applyCustom(prefs); refresh();
  },
  onSetCustomColor: (kind, hex) => {          // kind: ac | tx | bg; hex or null to clear
    prefs = { ...prefs, colors: { ...prefs.colors, [kind]: hex || null } };
    savePrefs(prefs); applyCustom(prefs); refresh();
  },
  onResetCustom: () => {
    prefs = { ...prefs, font: "system", fontScale: 1, colors: {} };
    savePrefs(prefs); applyCustom(prefs); refresh();
  },
  onSignOut: async () => { await signOut(client); boot(); },
};

async function subscribeRealtime() {
  realtimeOn = true;
  client.removeAllChannels();       // drop any prior subscription so re-sign-in doesn't stack channels
  // postgres_changes enforces RLS on the socket separately from REST writes. Our RLS is
  // `auth.uid() in (household)`, so the socket MUST carry the signed-in user's JWT — otherwise
  // auth.uid() is null server-side and every change event is filtered out (channel SUBSCRIBEs,
  // but zero events arrive). supabase-js auto-propagation is version/timing-fragile, so set it
  // explicitly before subscribing.
  try {
    const { data } = await client.auth.getSession();
    const token = data.session && data.session.access_token;
    if (token) await client.realtime.setAuth(token);
  } catch { /* fall through: subscribe anyway; ensureFreshSession re-sets on reconnect */ }
  // Server-authoritative: any change refetches & replaces. Out-of-order events are inherently
  // safe (we always render the latest full fetch); own echoes are dropped via the pending set.
  const onChange = (p) => {
    if (RT_DEBUG) console.log("[realtime] event", p.table, p.eventType, p.new || p.old);
    if (!isSelfEcho(p.new || p.old, pending)) scheduleRefresh();
  };
  client.channel("db-changes")
    .on("postgres_changes", { event: "*", schema: "public", table: "items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "lists" }, onChange)
    // Deals only surface on the home view; ignore their (bulk, weekly) churn elsewhere.
    .on("postgres_changes", { event: "*", schema: "public", table: "deals" },
      (p) => { if (RT_DEBUG) console.log("[realtime] deals", p.eventType); if (state.view === "lists") scheduleRefresh(); })
    .subscribe((status, err) => {
      // Events missed while the socket was down are never replayed, so every RE-join (after a
      // drop / backgrounding) re-fetches to catch up. The first join already has fresh data.
      if (status === "SUBSCRIBED") { if (everSubscribed) scheduleRefresh(); everSubscribed = true; }
      // SUBSCRIBED = socket joined. If you see SUBSCRIBED but partner edits never log an
      // "[realtime] event" line above, the table isn't in the supabase_realtime publication
      // (or RLS is still filtering). CHANNEL_ERROR/TIMED_OUT = connection/config problem.
      if (RT_DEBUG) console.log("[realtime] channel status:", status, err || "");
    });
}

// Refresh the auth token when the app resumes or reconnects, if it's within ~2 min of expiry,
// so the first write after the phone was idle doesn't hit a stale JWT. attempt() is the backstop.
async function ensureFreshSession() {
  try {
    const { data } = await client.auth.getSession();
    const s = data.session;
    if (s && s.expires_at && s.expires_at * 1000 - Date.now() < 120000) {
      const { data: refreshed } = await client.auth.refreshSession();
      // Hand the fresh token to the realtime socket too, so RLS keeps passing on the
      // subscription after a token rotation (otherwise events silently stop post-refresh).
      const token = refreshed && refreshed.session && refreshed.session.access_token;
      if (token) await client.realtime.setAuth(token);
    }
  } catch { /* ignore — the write-path retry recovers a stale token on the next save */ }
}

// Bound once, early in boot — so reconnect recovery works even if we first loaded offline
// (Supabase's own socket auto-reconnects when the network returns; we just re-fetch).
function bindNetListeners() {
  if (netListenersBound) return;
  netListenersBound = true;
  window.addEventListener("online", () => { setOffline(false); ensureFreshSession(); refresh().catch(() => {}); });
  window.addEventListener("offline", () => setOffline(true));
  // Mobile PWAs suspend in the background: the realtime socket usually dies and edits made in the
  // meantime are never replayed. On return, refresh the token, rejoin the channel if it's no longer
  // joined, and always re-fetch so the list is current instead of whatever it showed when we left.
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") return;
    await ensureFreshSession();
    if (!realtimeOn) return;
    if (!client.getChannels().some((c) => c.state === "joined")) subscribeRealtime();
    scheduleRefresh();
  });
}

// OS/browser back button: if a sheet/dialog is open, back closes it (staying on the screen);
// otherwise step back to the previous screen from history instead of exiting the app.
window.addEventListener("popstate", (e) => {
  const overlay = document.querySelector(".emoji-overlay");
  if (overlay) {
    overlay.remove();
    try { history.pushState({ gl: navState }, ""); } catch { /* ignore */ }  // re-consume: stay put
    return;
  }
  navState = (e.state && e.state.gl) || { view: "lists", listId: null };
  state = { view: navState.view || "lists", listId: navState.listId || null };
  storeFilter = null;
  refresh();
});

// Reject (instead of hanging forever) if a load-time network call stalls, so boot()'s catch can
// retry. A hung fetch never throws on its own — that's the away-from-home trap a plain try/catch misses.
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), ms))]);
}

async function boot(attempt = 0) {
  bindNetListeners();
  if (offline) setOffline(true);          // surface the standing banner if we booted offline
  try {
    // getSession + the first fetch can hang/fail on a flaky or away-from-home network at load.
    const session = await withTimeout(currentSession(client), 8000);
    if (!session) { renderSignIn(app, async (email, pw) => { await signIn(client, email, pw); boot(); }); return; }
    await withTimeout(refresh(), 12000);
    navState = { view: "lists", listId: null };
    try { history.replaceState({ gl: navState }, ""); } catch { /* ignore */ }
    await subscribeRealtime();
  } catch (e) {
    // Auto-retry with backoff instead of dead-ending on a manual reload; self-heals once the
    // network returns (the online listener also re-fetches).
    const loading = app.querySelector(".loading");
    if (loading) loading.textContent = "Connecting…";
    setOffline(!navigator.onLine);
    setTimeout(() => boot(attempt + 1), Math.min(2000 * (attempt + 1), 8000));
  }
}
boot();

// Keyboard overlays the page instead of resizing it (viewport meta: interactive-widget=overlays-content).
// With overlays-content Chrome no longer shrinks visualViewport, so read the keyboard height from the
// VirtualKeyboard API (fallback: visualViewport) and expose it as --kb; the CSS pads the page by it.
{
  const root = document.documentElement.style;
  let open = false;
  const setKb = (px) => {
    const kb = px > 80 ? px : 0;
    root.setProperty("--kb", kb + "px");
    document.documentElement.classList.toggle("kb", kb > 0);
    // On opening for the add-bar, jump to the end so the last item sits right above it.
    if (kb && !open && document.activeElement?.closest(".addbar")) {
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    open = kb > 0;
  };
  if (navigator.virtualKeyboard) {
    navigator.virtualKeyboard.overlaysContent = true;
    navigator.virtualKeyboard.addEventListener("geometrychange", (e) => setKb(e.target.boundingRect.height));
  } else if (window.visualViewport) {
    const vv = window.visualViewport;
    const sync = () => setKb(window.innerHeight - vv.height - vv.offsetTop);
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
  }
}
