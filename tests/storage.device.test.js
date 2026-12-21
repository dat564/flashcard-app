// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, vi } from "vitest";

// Mở app không chờ mạng: dựng từ bản lưu trên máy, rồi gộp với máy chủ ở nền.
// Máy chủ giả có dữ liệu thật trong bộ nhớ: cards / user_kv / reviews theo user_id.
const net = vi.hoisted(() => ({ fail: false, db: { cards: [], user_kv: [], reviews: [] }, writes: [] }));
vi.mock("../src/lib/supabaseClient", () => {
  const query = (table) => {
    const call = { table, op: "select", eq: {} };
    const q = {
      select: () => q,
      order: () => q,
      range: () => q,
      maybeSingle: () => ((call.single = true), q),
      upsert: (rows) => ((call.op = "upsert"), (call.rows = [].concat(rows)), q),
      delete: () => ((call.op = "delete"), q),
      eq: (k, v) => ((call.eq[k] = v), q),
      in: (k, v) => ((call.in = v), q),
      then: (ok, bad) =>
        (async () => {
          if (net.fail) return { data: null, error: new Error("mất mạng") };
          const rows = net.db[table];
          const match = (r) => Object.entries(call.eq).every(([k, v]) => r[k] === v);
          if (call.op === "select") {
            const found = rows.filter(match);
            return { data: call.single ? found[0] ?? null : found, error: null };
          }
          net.writes.push(call);
          if (call.op === "upsert") {
            const keyOf = {
              cards: (r) => `${r.user_id}|${r.word_id}`,
              user_kv: (r) => `${r.user_id}|${r.key}`,
              reviews: (r) => `${r.user_id}|${r.word_id}|${r.ts}`,
            }[table];
            for (const r of call.rows) {
              const i = rows.findIndex((x) => keyOf(x) === keyOf(r));
              if (i < 0) rows.push(r);
              else if (table !== "reviews") rows[i] = r;
            }
          } else {
            net.db[table] = rows.filter((r) => !(match(r) && (!call.in || call.in.includes(r.word_id))));
          }
          return { data: null, error: null };
        })().then(ok, bad),
    };
    return q;
  };
  return { supabase: { from: query } };
});


import * as cloud from "../src/lib/storageCloud";
import { readSnapshot, deleteSnapshot, __resetOutboxForTests } from "../src/lib/outbox";

const fresh = () => ({ cards: {}, stats: {}, lists: [], settings: {} });
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 5; i++) await tick();
};
// Đóng tab: pagehide ghi nốt bản trên máy, rồi bỏ hết RAM và đóng IndexedDB
const closeTab = async () => {
  window.dispatchEvent(new Event("pagehide"));
  await settle();
  cloud.unloadStorage();
  __resetOutboxForTests();
};

beforeEach(async () => {
  net.fail = false;
  net.db = { cards: [], user_kv: [], reviews: [] };
  net.writes = [];
  cloud.unloadStorage();
  __resetOutboxForTests();
  await new Promise((r) => {
    const req = indexedDB.deleteDatabase("toeic-outbox");
    req.onsuccess = req.onerror = req.onblocked = () => r();
  });
});

// Lần đầu trên máy: đăng nhập, học 1 thẻ, đóng tab (bản trên máy đã có thẻ đó)
async function firstVisit() {
  await cloud.loadFromServer("A", fresh);
  await cloud.saveProgress({ ...fresh(), stats: { d1: { reviewed: 1 } }, cards: { 1: { reps: 1, lastReviewed: 100 } } });
  await cloud.logReview({ c: 1, t: 100, g: 3 });
  await closeTab();
}

describe("mở app từ bản trên máy", () => {
  it("chưa có bản trên máy thì trả về null", async () => {
    expect(await cloud.loadFromDevice("A", fresh)).toBeNull();
  });

  it("có bản trên máy: dựng được tiến độ và nhật ký mà không gọi máy chủ", async () => {
    await firstVisit();
    net.fail = true; // mất mạng hoàn toàn
    const p = await cloud.loadFromDevice("A", fresh);
    expect(p.cards[1]).toEqual({ reps: 1, lastReviewed: 100 });
    expect(p.stats).toEqual({ d1: { reviewed: 1 } });
    expect(await cloud.getReviews()).toEqual([{ c: "1", t: 100, g: 3 }]);
  });

  it("học khi chưa xác minh: không ghi gì lên máy chủ, giữ trong hàng chờ trên máy", async () => {
    await firstVisit();
    const before = net.writes.length;
    const p = await cloud.loadFromDevice("A", fresh);
    await cloud.saveProgress({ ...p, cards: { ...p.cards, 2: { reps: 1, lastReviewed: 200 } } });
    await cloud.logReview({ c: 2, t: 200, g: 3 });
    await settle();
    expect(net.writes.length).toBe(before);
    expect(await cloud.flushSaves()).toBe(false); // chưa lên máy chủ
    await closeTab();

    // mở lại lần nữa vẫn còn thẻ 2 (từ hàng chờ)
    const again = await cloud.loadFromDevice("A", fresh);
    expect(again.cards[2]).toEqual({ reps: 1, lastReviewed: 200 });
  });

  it("refreshFromServer: gửi phần học trên máy và nhận phần mới từ máy chủ", async () => {
    await firstVisit();
    // máy chủ có thêm thẻ 3 (học ở lần trước nhưng bản trên máy chưa kịp có)
    net.db.cards.push({ user_id: "A", word_id: "3", data: { reps: 2, lastReviewed: 300 } });
    const p = await cloud.loadFromDevice("A", fresh);
    await cloud.saveProgress({ ...p, cards: { ...p.cards, 2: { reps: 1, lastReviewed: 400 } } });
    await cloud.logReview({ c: 2, t: 400, g: 3 });

    const seen = [];
    const off = cloud.onDataReplaced((d) => seen.push(d));
    expect(await cloud.refreshFromServer(fresh)).toBe(true);
    off();
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0].cards).sort()).toEqual(["1", "2", "3"]);
    expect(await cloud.flushSaves()).toBe(true);
    expect(net.db.cards.map((r) => r.word_id).sort()).toEqual(["1", "2", "3"]);
    expect(net.db.reviews.map((r) => r.ts).sort()).toEqual([100, 400]);
  });

  it("máy chủ giống bản trên máy: không báo thay dữ liệu, không ghi lại thẻ nào", async () => {
    await firstVisit();
    await cloud.loadFromDevice("A", fresh);
    const before = net.writes.length;
    const seen = [];
    const off = cloud.onDataReplaced((d) => seen.push(d));
    expect(await cloud.refreshFromServer(fresh)).toBe(true);
    off();
    expect(seen).toHaveLength(0);
    await cloud.flushSaves();
    expect(net.writes.length).toBe(before);
  });

  it("thẻ máy chủ mới hơn bản học trên máy thì giữ bản máy chủ", async () => {
    await firstVisit();
    const p = await cloud.loadFromDevice("A", fresh);
    await cloud.saveProgress({ ...p, cards: { 1: { reps: 2, lastReviewed: 150 } } });
    net.db.cards[0].data = { reps: 9, lastReviewed: 900 };
    await cloud.refreshFromServer(fresh);
    expect(cloud.loadProgress().cards[1].reps).toBe(9);
  });

  it("mất mạng khi làm mới: báo false, vẫn giữ lệnh ghi; có mạng lại thì làm tiếp được", async () => {
    await firstVisit();
    const p = await cloud.loadFromDevice("A", fresh);
    await cloud.saveProgress({ ...p, cards: { ...p.cards, 5: { reps: 1, lastReviewed: 500 } } });
    net.fail = true;
    expect(await cloud.refreshFromServer(fresh)).toBe(false);
    cloud.noteOffline();
    expect(cloud.getSaveState()).toBe("error");
    net.fail = false;
    expect(await cloud.refreshFromServer(fresh)).toBe(true);
    expect(await cloud.flushSaves()).toBe(true);
    expect(net.db.cards.map((r) => r.word_id).sort()).toEqual(["1", "5"]);
  });

  it("xóa bản trên máy (đăng xuất / bị đá) thì lần sau không mở nhanh được nữa", async () => {
    await firstVisit();
    expect(await readSnapshot("A")).not.toBeNull();
    await deleteSnapshot("A");
    await settle();
    expect(await cloud.loadFromDevice("A", fresh)).toBeNull();
  });

  it("bản trên máy của A không mở được cho B", async () => {
    await firstVisit();
    expect(await cloud.loadFromDevice("B", fresh)).toBeNull();
  });
});
