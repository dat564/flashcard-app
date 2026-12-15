// Lưu tiến độ THEO TÀI KHOẢN trên Supabase. Không lưu dữ liệu học vào máy
// (ngoại lệ duy nhất: bản tóm tắt nhắc học, chỉ khi bật nhắc — xem reminderSnapshot trong reminder.js).
// Trong trình duyệt chỉ giữ bản sao trong bộ nhớ (RAM) của tab đang mở; đóng tab là mất bản sao đó.
import { supabase } from "./supabaseClient";

const PAGE = 1000;
const CHUNK = 500;
const DEL_CHUNK = 200;
const RETRY_MS = 10000;

let userId = null;
let cache = null; // tiến độ hiện tại (cards + meta) trong RAM
let persisted = { cards: new Map(), meta: "" }; // trạng thái đã chắc chắn nằm trên server
let reviews = []; // nhật ký ôn trong RAM: [{ c, t, g, n? }]
let pendingRev = []; // dòng nhật ký chưa gửi được
let pendingDel = []; // dòng nhật ký đã hoàn tác nhưng chưa xóa được trên server: [{ c, t }]
let pendingClear = false; // đã yêu cầu xóa toàn bộ nhật ký nhưng chưa xóa được trên server
let epoch = 0; // tăng mỗi lần dỡ dữ liệu; lệnh mạng của phiên cũ về muộn sẽ bị bỏ qua
let queue = Promise.resolve();
let lastP = null;
let retryTimer = 0;
let saveFailed = false;
let reviewFailed = false;
let lastError = null;
let saveState = "saved"; // "saved" | "saving" | "error"
const listeners = new Set();

function setState(s) {
  if (s === saveState) return;
  saveState = s;
  listeners.forEach((cb) => cb(s));
}
export const getSaveState = () => saveState;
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

/** Gọi sau khi đăng nhập thành công, trước khi dựng app. makeFresh = freshProgress từ storage.js */
export async function loadFromServer(uid, makeFresh) {
  unloadStorage();
  userId = uid;
  const [cardRows, metaRes, reviewRows] = await Promise.all([
    fetchAll("cards", "word_id,data", ["word_id"]),
    supabase.from("user_kv").select("data").eq("user_id", uid).eq("key", "meta").maybeSingle(),
    fetchAll("reviews", "word_id,ts,data", ["word_id", "ts"]),
  ]);
  if (metaRes.error) throw metaRes.error;
  const cards = {};
  for (const r of cardRows) cards[r.word_id] = r.data;
  const meta = metaRes.data?.data ?? null;
  cache = { ...makeFresh(), ...(meta || {}), cards };
  persisted = {
    cards: new Map(Object.entries(cards)),
    meta: meta ? JSON.stringify(meta) : "", // tài khoản mới: chưa có meta, lần lưu đầu sẽ ghi
  };
  reviews = reviewRows.map((r) => reviewRow({ c: r.word_id, t: r.ts, g: r.data?.g, n: r.data?.n }));
  return cache;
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
function enqueue(task) {
  const uid = userId;
  const mine = epoch;
  const alive = () => mine === epoch; // false: đã đăng xuất / đổi tài khoản trong lúc chờ mạng
  const run = async () => {
    if (!uid || !alive()) return;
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
  } catch (e) {
    if (alive()) saveFailed = true; // snapshot giữ nguyên → lần sau ghi lại phần còn thiếu
    throw e;
  }
}

export function saveProgress(p) {
  if (!userId) return Promise.resolve();
  cache = p;
  lastP = p;
  return enqueue((uid, alive) => doSave(p, uid, alive));
}

// ---------- nhật ký ôn ----------
const reviewsDirty = () => pendingClear || pendingRev.length > 0 || pendingDel.length > 0;

// Thứ tự bắt buộc: xóa toàn bộ → thêm dòng mới → xóa dòng đã hoàn tác.
// Phần nào lỗi thì giữ lại trong hàng chờ để lần thử sau làm tiếp.
async function flushReviews(uid, alive) {
  let batch = [];
  try {
    if (pendingClear) {
      const { error } = await supabase.from("reviews").delete().eq("user_id", uid);
      if (error) throw error;
      if (!alive()) return;
      pendingClear = false;
    }
    batch = pendingRev.splice(0);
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
  } catch (e) {
    if (alive()) {
      reviewFailed = true;
      // trả lại hàng chờ, trừ những dòng đã bị hoàn tác / xóa sạch trong lúc đang gửi
      const undone = new Set(pendingDel.map(reviewKey));
      if (!pendingClear) pendingRev.unshift(...batch.filter((r) => !undone.has(reviewKey(r))));
    }
    throw e;
  }
}

export async function logReview(entry) {
  const r = reviewRow(entry);
  reviews.push(r);
  pendingRev.push(r);
  await enqueue(flushReviews);
}

export async function removeReview(c, t) {
  const key = `${c}:${t}`;
  reviews = reviews.filter((r) => reviewKey(r) !== key);
  pendingRev = pendingRev.filter((r) => reviewKey(r) !== key);
  pendingDel.push({ c: String(c), t: Number(t) });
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
  if (added) await enqueue(flushReviews);
  return added;
}

export async function clearReviews() {
  reviews = [];
  pendingRev = [];
  pendingDel = [];
  pendingClear = true;
  await enqueue(flushReviews);
}

/** Đợi mọi thứ đang chờ ghi xong. Trả về true nếu đã lưu hết. Gọi trước khi đăng xuất. */
export async function flushSaves() {
  if (!userId) return true;
  if (lastP) saveProgress(lastP);
  if (reviewsDirty()) enqueue(flushReviews);
  await queue;
  return saveState === "saved";
}

if (typeof window !== "undefined") {
  window.addEventListener("online", retry);
  window.addEventListener("beforeunload", (e) => {
    if (userId && saveState !== "saved") {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}
