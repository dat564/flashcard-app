// Lưu tiến độ THEO TÀI KHOẢN trên Supabase (bản gốc). Trên máy (IndexedDB, outbox.js) giữ:
//  - bản sao đã được máy chủ xác nhận (snapshot): mở app là vào học ngay từ bản này (loadFromDevice),
//    rồi mới kiểm tra phiên / thiết bị và tải bản mới từ máy chủ ở nền (refreshFromServer);
//    xóa khi đăng xuất / bị đá / hủy duyệt (deleteSnapshot, gọi từ AuthGate);
//  - hàng chờ CHƯA gửi được lên máy chủ: gửi xong là xóa; mất mạng rồi đóng tab thì lần mở sau
//    gộp lại (bản mới hơn thắng) và gửi tiếp;
//  - bản tóm tắt nhắc học, chỉ khi bật nhắc (xem reminderSnapshot trong reminder.js).
import { supabase } from "./supabaseClient";
import { outboxReady, readOutbox, writeOutbox, readSnapshot, writeSnapshot } from "./outbox";

const PAGE = 1000;
const CHUNK = 500;
const DEL_CHUNK = 200;
const RETRY_MS = 10000;
const SNAP_MS = 1500;

let userId = null;
let cache = null; // tiến độ hiện tại (cards + meta) trong RAM
let persisted = { cards: new Map(), meta: "" }; // trạng thái đã chắc chắn nằm trên server
let reviews = []; // nhật ký ôn trong RAM: [{ c, t, g, n? }]
let pendingRev = []; // dòng nhật ký chưa gửi được
let pendingDel = []; // dòng nhật ký đã hoàn tác nhưng chưa xóa được trên server: [{ c, t }]
let pendingClear = false; // đã yêu cầu xóa toàn bộ nhật ký nhưng chưa xóa được trên server
let inflightRev = []; // dòng nhật ký đang gửi (đã rút khỏi pendingRev nhưng server chưa xác nhận)
let localChangeAt = 0; // lần cuối có thay đổi chưa gửi (để so mới/cũ khi khôi phục hàng chờ)
let outboxHasData = false; // IndexedDB đang giữ một hàng chờ của tài khoản này
let epoch = 0; // tăng mỗi lần dỡ dữ liệu; lệnh mạng của phiên cũ về muộn sẽ bị bỏ qua
let queue = Promise.resolve();
let lastP = null;
let retryTimer = 0;
let saveFailed = false;
let reviewFailed = false;
let lastError = null;
let held = false; // mở từ bản trên máy, chưa xác minh với máy chủ: giữ mọi lệnh ghi trong hàng chờ
let snapTimer = 0;
let saveState = "saved"; // "saved" | "saving" | "error"
const listeners = new Set();

function setState(s) {
  if (s === saveState) return;
  saveState = s;
  listeners.forEach((cb) => cb(s));
}
export const getSaveState = () => saveState;
/** true: phần chưa gửi được đang giữ trên máy (IndexedDB), đóng tab không mất. */
export const pendingKeptOnDevice = () => outboxReady();
export function onSaveState(cb) {
  listeners.add(cb);
  cb(saveState);
  return () => listeners.delete(cb);
}

const reviewRow = (r) => ({
  c: String(r.c ?? r.wordId ?? ""),
  t: Number(r.t ?? r.ts),
  g: r.g,
  ...(r.n === 0 || r.n === 1 ? { n: r.n } : {}),
});
const reviewKey = (r) => `${r.c}:${r.t}`;
const splitProgress = (p) => {
  const { cards, ...meta } = p;
  return { cards: cards || {}, meta };
};

async function fetchAll(table, columns, order) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select(columns).eq("user_id", userId);
    for (const o of order) q = q.order(o);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function fetchServer(uid) {
  const [cardRows, metaRes, reviewRows] = await Promise.all([
    fetchAll("cards", "word_id,data", ["word_id"]),
    supabase.from("user_kv").select("data,updated_at").eq("user_id", uid).eq("key", "meta").maybeSingle(),
    fetchAll("reviews", "word_id,ts,data", ["word_id", "ts"]),
  ]);
  if (metaRes.error) throw metaRes.error;
  const cards = {};
  for (const r of cardRows) cards[r.word_id] = r.data;
  return {
    cards,
    meta: metaRes.data?.data ?? null,
    metaAt: Number(metaRes.data?.updated_at) || 0,
    reviews: reviewRows.map((r) => reviewRow({ c: r.word_id, t: r.ts, g: r.data?.g, n: r.data?.n })),
  };
}

// Đặt bản gốc (đã có trên máy chủ) rồi gộp hàng chờ box vào; trả về meta sẽ dùng.
function adoptBase(cards, metaStr, list, box, metaAt) {
  persisted = { cards: new Map(Object.entries(cards)), meta: metaStr };
  reviews = list;
  const meta = metaStr ? JSON.parse(metaStr) : null;
  if (!box || typeof box !== "object") return meta;
  outboxHasData = true;
  return applyOutbox(box, cards, meta, metaAt);
}

// Có hàng chờ khôi phục: gửi lên ngay (không có gì khác máy chủ thì lần chạy này xóa luôn hàng chờ)
function sendRestored() {
  lastP = cache;
  enqueue((u, alive) => doSave(cache, u, alive));
  if (reviewsDirty()) enqueue(flushReviews);
}

/** Gọi sau khi đăng nhập thành công, trước khi dựng app. makeFresh = freshProgress từ storage.js */
export async function loadFromServer(uid, makeFresh) {
  unloadStorage();
  userId = uid;
  const mine = epoch;
  const [srv, box] = await Promise.all([fetchServer(uid), readOutbox(uid)]);
  if (mine !== epoch) return cache; // đã đổi tài khoản trong lúc tải
  const cards = { ...srv.cards };
  // tài khoản mới: chưa có meta, lần lưu đầu sẽ ghi
  const meta = adoptBase(cards, srv.meta ? JSON.stringify(srv.meta) : "", srv.reviews, box, srv.metaAt);
  cache = { ...makeFresh(), ...(meta || {}), cards };
  scheduleSnapshot();
  if (box) sendRestored();
  return cache;
}

/**
 * Mở app không chờ mạng: dựng tiến độ từ bản đã lưu trên máy (+ hàng chờ còn sót).
 * Trả về null nếu máy này chưa có bản nào của uid. Mọi lệnh ghi bị giữ lại cho tới khi
 * refreshFromServer chạy xong (sau khi AuthGate đã xác minh phiên, quyền và thiết bị).
 */
export async function loadFromDevice(uid, makeFresh) {
  unloadStorage();
  const mine = epoch;
  const [snap, box] = await Promise.all([readSnapshot(uid), readOutbox(uid)]);
  if (mine !== epoch || !snap || typeof snap !== "object" || !snap.cards) return null;
  userId = uid;
  held = true;
  const cards = { ...snap.cards };
  const list = (Array.isArray(snap.reviews) ? snap.reviews : []).map(reviewRow);
  const meta = adoptBase(cards, typeof snap.meta === "string" ? snap.meta : "", list, box, Number(snap.at) || 0);
  cache = { ...makeFresh(), ...(meta || {}), cards };
  if (box) sendRestored(); // nằm chờ trong hàng đợi, chỉ gửi khi hết giữ
  return cache;
}

/** Mất mạng khi đang dùng bản trên máy: nếu có thay đổi chưa gửi thì báo cho người dùng biết. */
export function noteOffline() {
  if (held && userId && pendingSnapshot()) setState("error");
}

const sameJson = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Tải bản mới từ máy chủ và gộp với những gì đã học trên máy từ lúc mở app (bản mới hơn thắng),
 * rồi thôi giữ lệnh ghi và gửi phần chênh lệch. Trả về true nếu xong, false nếu lỗi (mất mạng...).
 * Tiến độ thay đổi so với bản đang hiển thị thì báo qua onDataReplaced.
 */
export async function refreshFromServer(makeFresh) {
  if (!userId) return false;
  let ok = false;
  await enqueue(async (uid, alive) => {
    const srv = await fetchServer(uid);
    if (!alive()) return;
    // phần đã học trên máy mà máy chủ chưa có (tính theo bản gốc cũ), kể cả lượt chấm trong lúc tải
    const box = pendingSnapshot();
    if (box) box.at = localChangeAt || Date.now();
    const current = lastP || cache;
    const cur = current?.cards || {};
    // thẻ giống hệt thì giữ đúng object đang dùng, để lần lưu sau không coi là "đã đổi"
    for (const [id, c] of Object.entries(srv.cards)) if (cur[id] && sameJson(cur[id], c)) srv.cards[id] = cur[id];
    pendingRev = [];
    pendingDel = [];
    pendingClear = false;
    outboxHasData = false;
    const cards = { ...srv.cards };
    const meta = adoptBase(cards, srv.meta ? JSON.stringify(srv.meta) : "", srv.reviews, box, srv.metaAt);

    const fresh = makeFresh();
    const curMeta = current ? splitProgress(current).meta : null;
    const ids = Object.keys(cards);
    const unchanged =
      ids.length === Object.keys(cur).length &&
      ids.every((id) => cards[id] === cur[id]) &&
      sameJson({ ...fresh, ...(meta || {}), cards: 0 }, { ...fresh, ...(curMeta || {}), cards: 0 });
    if (!unchanged) {
      cache = { ...fresh, ...(meta || {}), cards };
      if (lastP) lastP = cache;
      dataListeners.forEach((cb) => cb(cache));
    }
    held = false;
    ok = true;
    scheduleSnapshot();
    if (box) sendRestored();
  }, true);
  return ok;
}

const dataListeners = new Set();
/** Nghe khi tiến độ trong RAM bị thay bằng bản gộp với máy chủ (useProgress cập nhật state). */
export function onDataReplaced(cb) {
  dataListeners.add(cb);
  return () => dataListeners.delete(cb);
}

// ---------- bản sao trên máy ----------
function snapshotRecord() {
  const unsent = new Set([...pendingRev, ...inflightRev].map(reviewKey));
  return {
    cards: Object.fromEntries(persisted.cards),
    meta: persisted.meta,
    reviews: reviews.filter((r) => !unsent.has(reviewKey(r))),
    at: Date.now(),
  };
}
function writeSnapshotNow() {
  clearTimeout(snapTimer);
  snapTimer = 0;
  if (userId && !held) writeSnapshot(userId, snapshotRecord());
}
function scheduleSnapshot() {
  if (held) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(writeSnapshotNow, SNAP_MS);
}

const stamp = (c) => Number(c?.lastReviewed) || 0;

// Gộp hàng chờ còn sót vào dữ liệu vừa tải (sửa trực tiếp cards/reviews/pending*). Trả về meta sẽ dùng.
// Bản nào mới hơn thì thắng, để hàng chờ cũ không đè lên tiến độ đã học sau đó ở thiết bị khác.
function applyOutbox(box, cards, serverMeta, serverMetaAt) {
  const at = Number(box.at) || 0;
  for (const [id, c] of Object.entries(box.cards || {})) {
    if (!c || typeof c !== "object") continue;
    if (!(id in cards) || stamp(cards[id]) <= stamp(c)) cards[id] = c;
  }
  for (const id of Array.isArray(box.removed) ? box.removed : []) {
    if (id in cards && stamp(cards[id]) <= at) delete cards[id];
  }
  const meta = box.meta && typeof box.meta === "object" && at >= serverMetaAt ? box.meta : serverMeta;

  if (box.clear) {
    reviews = [];
    pendingClear = true;
  }
  const valid = (r) => r.c && Number.isFinite(r.t) && (r.g === 1 || r.g === 3);
  const have = new Set(reviews.map(reviewKey));
  for (const raw of Array.isArray(box.rev) ? box.rev : []) {
    const r = reviewRow(raw || {});
    if (!valid(r) || have.has(reviewKey(r))) continue;
    have.add(reviewKey(r));
    reviews.push(r);
    pendingRev.push(r);
  }
  const dels = (Array.isArray(box.del) ? box.del : [])
    .map((d) => ({ c: String(d?.c ?? ""), t: Number(d?.t) }))
    .filter((d) => d.c && Number.isFinite(d.t));
  if (dels.length) {
    const gone = new Set(dels.map(reviewKey));
    reviews = reviews.filter((r) => !gone.has(reviewKey(r)));
    pendingRev = pendingRev.filter((r) => !gone.has(reviewKey(r)));
    pendingDel = dels;
  }
  localChangeAt = at;
  return meta;
}

// ---------- hàng chờ trên máy (IndexedDB) ----------
function pendingSnapshot() {
  const snap = {
    cards: {},
    removed: [],
    meta: null,
    rev: [...inflightRev, ...pendingRev],
    del: [...pendingDel],
    clear: pendingClear,
  };
  let any = snap.clear || snap.rev.length > 0 || snap.del.length > 0;
  if (lastP) {
    const { cards, meta } = splitProgress(lastP);
    for (const [id, c] of Object.entries(cards)) {
      if (persisted.cards.get(id) !== c) {
        snap.cards[id] = c;
        any = true;
      }
    }
    for (const id of persisted.cards.keys()) {
      if (!(id in cards)) {
        snap.removed.push(id);
        any = true;
      }
    }
    if (JSON.stringify(meta) !== persisted.meta) {
      snap.meta = meta;
      any = true;
    }
  }
  return any ? snap : null;
}

/** Ghi lại phần chưa gửi vào IndexedDB (hoặc xóa nếu đã gửi hết). Gọi sau mỗi thay đổi hàng chờ. */
function syncOutbox(changed = false) {
  if (!userId) return;
  if (changed) localChangeAt = Date.now();
  const snap = pendingSnapshot();
  if (!snap && !outboxHasData) return;
  outboxHasData = !!snap;
  writeOutbox(userId, snap && { ...snap, at: localChangeAt || Date.now() });
}

/** Xóa sạch dữ liệu trong RAM (khi đăng xuất / bị đá / hủy duyệt). */
export function unloadStorage() {
  epoch++;
  clearTimeout(retryTimer);
  userId = null;
  cache = null;
  persisted = { cards: new Map(), meta: "" };
  reviews = [];
  pendingRev = [];
  pendingDel = [];
  pendingClear = false;
  inflightRev = [];
  localChangeAt = 0;
  outboxHasData = false; // bản ghi trong IndexedDB vẫn giữ: lần đăng nhập sau sẽ gửi tiếp
  held = false;
  clearTimeout(snapTimer);
  snapTimer = 0;
  lastP = null;
  saveFailed = false;
  reviewFailed = false;
  lastError = null;
  queue = Promise.resolve();
  setState("saved");
}
export const __resetStorageForTests = unloadStorage;

export async function initStorage() {
  return "cloud"; // không còn mở IndexedDB
}
export const loadProgress = () => cache;
export const storageInfo = () => ({ backend: "cloud", lastError: lastError ? String(lastError.message || lastError) : null });

// ---------- hàng đợi ghi (tuần tự) ----------
function enqueue(task, force = false) {
  const uid = userId;
  const mine = epoch;
  const alive = () => mine === epoch; // false: đã đăng xuất / đổi tài khoản trong lúc chờ mạng
  const run = async () => {
    if (!uid || !alive()) return;
    if (held && !force) {
      // chưa xác minh với máy chủ: chỉ giữ trên máy, refreshFromServer sẽ gửi sau
      syncOutbox();
      return;
    }
    setState("saving");
    try {
      await task(uid, alive);
      if (!alive()) return;
      lastError = null;
    } catch (e) {
      if (!alive()) return;
      lastError = e;
      scheduleRetry();
    }
    syncOutbox();
    setState(saveFailed || reviewFailed ? "error" : "saved");
  };
  queue = queue.then(run, run);
  return queue;
}
function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(retry, RETRY_MS);
}
function retry() {
  if (!userId) return;
  if (lastP) saveProgress(lastP);
  if (reviewsDirty()) enqueue(flushReviews);
}

async function doSave(p, uid, alive) {
  const { cards, meta } = splitProgress(p);
  const changed = [];
  for (const [id, c] of Object.entries(cards)) if (persisted.cards.get(id) !== c) changed.push([id, c]);
  const removed = [...persisted.cards.keys()].filter((id) => !(id in cards));
  const metaStr = JSON.stringify(meta);
  const metaChanged = metaStr !== persisted.meta;
  if (!changed.length && !removed.length && !metaChanged) return;

  try {
    for (let i = 0; i < changed.length; i += CHUNK) {
      const rows = changed.slice(i, i + CHUNK).map(([id, c]) => ({
        user_id: uid,
        word_id: id,
        data: c,
        updated_at: Number(c?.lastReviewed) || Date.now(),
      }));
      const { error } = await supabase.from("cards").upsert(rows, { onConflict: "user_id,word_id" });
      if (error) throw error;
    }
    for (let i = 0; i < removed.length; i += DEL_CHUNK) {
      const { error } = await supabase
        .from("cards")
        .delete()
        .eq("user_id", uid)
        .in("word_id", removed.slice(i, i + DEL_CHUNK));
      if (error) throw error;
    }
    if (metaChanged) {
      const { error } = await supabase
        .from("user_kv")
        .upsert({ user_id: uid, key: "meta", data: meta, updated_at: Date.now() }, { onConflict: "user_id,key" });
      if (error) throw error;
    }
    if (!alive()) return;
    persisted = { cards: new Map(Object.entries(cards)), meta: metaStr };
    saveFailed = false;
    scheduleSnapshot();
  } catch (e) {
    if (alive()) saveFailed = true; // snapshot giữ nguyên → lần sau ghi lại phần còn thiếu
    throw e;
  }
}

export function saveProgress(p) {
  if (!userId) return Promise.resolve();
  cache = p;
  lastP = p;
  syncOutbox(true);
  return enqueue((uid, alive) => doSave(p, uid, alive));
}

// ---------- nhật ký ôn ----------
const reviewsDirty = () => pendingClear || pendingRev.length > 0 || pendingDel.length > 0;

// Thứ tự bắt buộc: xóa toàn bộ → thêm dòng mới → xóa dòng đã hoàn tác.
// Phần nào lỗi thì giữ lại trong hàng chờ để lần thử sau làm tiếp.
async function flushReviews(uid, alive) {
  let batch = [];
  let sending = null;
  try {
    if (pendingClear) {
      const { error } = await supabase.from("reviews").delete().eq("user_id", uid);
      if (error) throw error;
      if (!alive()) return;
      pendingClear = false;
    }
    batch = pendingRev.splice(0);
    sending = batch;
    inflightRev = sending;
    for (let i = 0; i < batch.length; i += CHUNK) {
      const rows = batch.slice(i, i + CHUNK).map((r) => ({
        user_id: uid,
        word_id: r.c,
        ts: r.t,
        data: { g: r.g, ...(r.n === 0 || r.n === 1 ? { n: r.n } : {}) },
      }));
      const { error } = await supabase
        .from("reviews")
        .upsert(rows, { onConflict: "user_id,word_id,ts", ignoreDuplicates: true });
      if (error) throw error;
      if (!alive()) return;
    }
    batch = [];
    while (pendingDel.length) {
      const d = pendingDel[0];
      const { error } = await supabase
        .from("reviews")
        .delete()
        .eq("user_id", uid)
        .eq("word_id", d.c)
        .eq("ts", d.t);
      if (error) throw error;
      if (!alive()) return;
      pendingDel = pendingDel.filter((x) => x !== d);
    }
    reviewFailed = false;
    scheduleSnapshot();
  } catch (e) {
    if (alive()) {
      reviewFailed = true;
      // trả lại hàng chờ, trừ những dòng đã bị hoàn tác / xóa sạch trong lúc đang gửi
      const undone = new Set(pendingDel.map(reviewKey));
      if (!pendingClear) pendingRev.unshift(...batch.filter((r) => !undone.has(reviewKey(r))));
    }
    throw e;
  } finally {
    if (inflightRev === sending) inflightRev = [];
  }
}

export async function logReview(entry) {
  const r = reviewRow(entry);
  reviews.push(r);
  pendingRev.push(r);
  syncOutbox(true);
  await enqueue(flushReviews);
}

export async function removeReview(c, t) {
  const key = `${c}:${t}`;
  reviews = reviews.filter((r) => reviewKey(r) !== key);
  pendingRev = pendingRev.filter((r) => reviewKey(r) !== key);
  pendingDel.push({ c: String(c), t: Number(t) });
  syncOutbox(true);
  await enqueue(flushReviews);
}

export async function getReviews() {
  return [...reviews].sort((a, b) => a.t - b.t);
}

export async function importReviews(list) {
  const have = new Set(reviews.map(reviewKey));
  let added = 0;
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw) continue;
    const r = reviewRow(raw);
    if (!r.c || !Number.isFinite(r.t) || (r.g !== 1 && r.g !== 3)) continue;
    const k = reviewKey(r);
    if (have.has(k)) continue;
    have.add(k);
    reviews.push(r);
    pendingRev.push(r);
    added++;
  }
  if (added) {
    syncOutbox(true);
    await enqueue(flushReviews);
  }
  return added;
}

export async function clearReviews() {
  reviews = [];
  pendingRev = [];
  pendingDel = [];
  pendingClear = true;
  syncOutbox(true);
  await enqueue(flushReviews);
}

/** Đợi mọi thứ đang chờ ghi xong. Trả về true nếu đã lưu hết. Gọi trước khi đăng xuất. */
export async function flushSaves() {
  if (!userId) return true;
  if (held) return !pendingSnapshot(); // chưa xác minh được với máy chủ: phần chưa gửi chỉ nằm trên máy
  if (lastP) saveProgress(lastP);
  if (reviewsDirty()) enqueue(flushReviews);
  await queue;
  return saveState === "saved";
}

if (typeof window !== "undefined") {
  window.addEventListener("online", retry);
  window.addEventListener("pagehide", () => snapTimer && writeSnapshotNow());
  window.addEventListener("beforeunload", (e) => {
    // còn hàng chờ trên máy thì không cần chặn: lần đăng nhập sau sẽ gửi tiếp
    if (userId && saveState !== "saved" && !outboxReady()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}
