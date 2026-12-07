// Đồng bộ IndexedDB <-> Supabase. IndexedDB vẫn là nguồn chính (offline-first);
// server chỉ là nơi đồng bộ + sao lưu.
//
// Bạn cần viết một "adapter" nối với tầng lưu trữ hiện có (xem src/lib/syncAdapter.example.js):
//   listCards():            Promise<Array<{ wordId: string, card: object }>>
//   putCards(items):        Promise<void>        // items: [{ wordId, card }]
//   listReviews():          Promise<Array<{ wordId: string, ts: number, ...rest }>>
//   addReviews(items):      Promise<void>
//   getSettings():          Promise<{ data: object, updatedAt: number } | null>
//   putSettings(s):         Promise<void>        // s: { data, updatedAt }

import { supabase, isSyncConfigured } from "./supabaseClient";
import { cardTime, mergeCards, diffReviews, pickSettings } from "./syncMerge";

const PAGE = 1000; // giới hạn mặc định của Supabase mỗi truy vấn
const CHUNK = 500;

async function fetchAll(table, columns, userId) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq("user_id", userId)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function upsertChunks(table, rows, onConflict, ignoreDuplicates = false) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase
      .from(table)
      .upsert(rows.slice(i, i + CHUNK), { onConflict, ignoreDuplicates });
    if (error) throw error;
  }
}

/**
 * Đồng bộ hai chiều. Gọi sau khi đăng nhập, sau mỗi phiên học, hoặc khi bấm nút.
 * @returns {Promise<{cardsUp:number,cardsDown:number,reviewsUp:number,reviewsDown:number,settings:string}>}
 */
let inflight = null;
export function syncNow(adapter) {
  if (!inflight) inflight = runSync(adapter).finally(() => (inflight = null));
  return inflight;
}

async function runSync(adapter) {
  if (!isSyncConfigured) throw new Error("Chưa cấu hình Supabase.");
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess?.session?.user?.id;
  if (!userId) throw new Error("Chưa đăng nhập.");

  // 1) Thẻ
  const [localCards, remoteRows] = await Promise.all([
    adapter.listCards(),
    fetchAll("cards", "word_id,data,updated_at", userId),
  ]);
  const toMap = (arr, getTime) =>
    new Map(arr.map((x) => [String(x.wordId), { card: x.card, time: getTime(x) }]));
  const local = toMap(localCards, (x) => cardTime(x.card));
  const remote = new Map(
    remoteRows.map((r) => [r.word_id, { card: r.data, time: Number(r.updated_at) }])
  );
  const cm = mergeCards(local, remote);

  await upsertChunks(
    "cards",
    cm.toRemote.map((x) => ({ user_id: userId, word_id: x.wordId, data: x.card, updated_at: x.time })),
    "user_id,word_id"
  );
  if (cm.toLocal.length) {
    await adapter.putCards(cm.toLocal.map((x) => ({ wordId: x.wordId, card: x.card })));
  }

  // 2) Nhật ký ôn (chỉ thêm)
  const [localReviews, remoteReviewRows] = await Promise.all([
    adapter.listReviews(),
    fetchAll("reviews", "word_id,ts,data", userId),
  ]);
  const remoteReviews = remoteReviewRows.map((r) => ({ wordId: r.word_id, ts: Number(r.ts), ...r.data }));
  const rm = diffReviews(localReviews, remoteReviews);

  await upsertChunks(
    "reviews",
    rm.toRemote.map(({ wordId, ts, ...rest }) => ({ user_id: userId, word_id: String(wordId), ts, data: rest })),
    "user_id,word_id,ts",
    true
  );
  if (rm.toLocal.length) await adapter.addReviews(rm.toLocal);

  // 3) Cài đặt (bản mới hơn thắng)
  const localSettings = await adapter.getSettings();
  const { data: remoteRow, error: sErr } = await supabase
    .from("settings")
    .select("data,updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (sErr) throw sErr;
  const remoteSettings = remoteRow ? { data: remoteRow.data, updatedAt: Number(remoteRow.updated_at) } : null;
  const pick = pickSettings(localSettings, remoteSettings);
  if (pick === "local") {
    const { error } = await supabase
      .from("settings")
      .upsert({ user_id: userId, data: localSettings.data, updated_at: localSettings.updatedAt || Date.now() }, { onConflict: "user_id" });
    if (error) throw error;
  } else if (pick === "remote") {
    await adapter.putSettings(remoteSettings);
  }

  return {
    cardsUp: cm.toRemote.length,
    cardsDown: cm.toLocal.length,
    reviewsUp: rm.toRemote.length,
    reviewsDown: rm.toLocal.length,
    settings: pick,
  };
}

// Gọi sau mỗi phiên học: gom nhiều lần gọi thành một lần đồng bộ, im lặng nếu chưa đăng nhập / offline.
let timer = null;
export function scheduleSync(adapter, delayMs = 3000) {
  if (!isSyncConfigured) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const { data } = await supabase.auth.getSession();
      if (data?.session) await syncNow(adapter);
    } catch (e) {
      console.warn("Đồng bộ nền thất bại:", e);
    }
  }, delayMs);
}

export async function deleteMyAccount() {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  await supabase.auth.signOut();
}
