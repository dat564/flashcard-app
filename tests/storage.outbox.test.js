// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, vi } from "vitest";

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
import { readOutbox, __resetOutboxForTests } from "../src/lib/outbox";

const fresh = () => ({ cards: {}, stats: {}, lists: [], settings: {} });
const tick = () => new Promise((r) => setTimeout(r, 0));
// Giả lập đóng tab: bỏ hết RAM, đóng kết nối IndexedDB (dữ liệu trong IndexedDB vẫn còn).
const closeTab = () => {
  cloud.unloadStorage();
  __resetOutboxForTests();
};

beforeEach(async () => {
  net.fail = false;
  net.db = { cards: [], user_kv: [], reviews: [] };
  net.writes = [];
  closeTab();
  await new Promise((r) => {
    const req = indexedDB.deleteDatabase("toeic-outbox");
    req.onsuccess = req.onerror = req.onblocked = () => r();
  });
});

describe("hàng chờ trên máy (IndexedDB)", () => {
  it("mất mạng rồi đóng tab: lần đăng nhập sau gửi đủ thẻ, meta và nhật ký ôn", async () => {
    await cloud.loadFromServer("A", fresh);
    net.fail = true;
    const p = { ...fresh(), stats: { "2026-12-18": { reviewed: 1 } }, cards: { 7: { reps: 1, lastReviewed: 100 } } };
    await cloud.saveProgress(p);
    await cloud.logReview({ c: 7, t: 100, g: 3 });
    expect(cloud.getSaveState()).toBe("error");
    expect(cloud.pendingKeptOnDevice()).toBe(true);
    await tick();
    closeTab();

    net.fail = false;
    const loaded = await cloud.loadFromServer("A", fresh);
    expect(loaded.cards[7]).toEqual({ reps: 1, lastReviewed: 100 });
    expect(loaded.stats["2026-12-18"]).toEqual({ reviewed: 1 });
    expect(await cloud.getReviews()).toEqual([{ c: "7", t: 100, g: 3 }]);
    expect(await cloud.flushSaves()).toBe(true);
    expect(net.db.cards.map((r) => [r.word_id, r.data.reps])).toEqual([["7", 1]]);
    expect(net.db.reviews.map((r) => [r.word_id, r.ts])).toEqual([["7", 100]]);
    expect(net.db.user_kv[0].data.stats).toEqual({ "2026-12-18": { reviewed: 1 } });
    await tick();
    expect(await readOutbox("A")).toBeNull(); // gửi xong thì xóa hàng chờ
  });

  it("gửi được ngay thì không để lại gì trên máy", async () => {
    await cloud.loadFromServer("A", fresh);
    await cloud.saveProgress({ ...fresh(), cards: { 1: { reps: 1, lastReviewed: 5 } } });
    await cloud.logReview({ c: 1, t: 5, g: 3 });
    await tick();
    expect(await readOutbox("A")).toBeNull();
  });

  it("thẻ trên máy chủ mới hơn hàng chờ thì giữ bản máy chủ", async () => {
    await cloud.loadFromServer("A", fresh);
    net.fail = true;
    await cloud.saveProgress({ ...fresh(), cards: { 1: { reps: 1, lastReviewed: 100 }, 2: { reps: 1, lastReviewed: 100 } } });
    await tick();
    closeTab();
    // thiết bị khác đã học thẻ 1 sau đó
    net.db.cards.push({ user_id: "A", word_id: "1", data: { reps: 9, lastReviewed: 500 } });
    net.fail = false;
    const loaded = await cloud.loadFromServer("A", fresh);
    expect(loaded.cards[1].reps).toBe(9);
    expect(loaded.cards[2].reps).toBe(1);
  });

  it("hoàn tác lúc mất mạng rồi đóng tab: lượt ôn bị xóa trên máy chủ ở lần sau", async () => {
    await cloud.loadFromServer("A", fresh);
    await cloud.logReview({ c: 3, t: 30, g: 1 });
    net.fail = true;
    await cloud.removeReview(3, 30);
    await tick();
    closeTab();
    net.fail = false;
    await cloud.loadFromServer("A", fresh);
    expect(await cloud.getReviews()).toEqual([]);
    await cloud.flushSaves();
    expect(net.db.reviews).toEqual([]);
  });

  it("hàng chờ của A không lọt sang B", async () => {
    await cloud.loadFromServer("A", fresh);
    net.fail = true;
    await cloud.logReview({ c: 1, t: 10, g: 3 });
    await tick();
    closeTab();
    net.fail = false;
    await cloud.loadFromServer("B", fresh);
    expect(await cloud.getReviews()).toEqual([]);
    await cloud.flushSaves();
    expect(net.db.reviews).toEqual([]);
    expect(await readOutbox("A")).not.toBeNull();
  });

  it("đóng tab khi nhật ký đang gửi dở: hàng chờ vẫn còn lượt đó", async () => {
    await cloud.loadFromServer("A", fresh);
    net.fail = true;
    const sending = cloud.logReview({ c: 4, t: 40, g: 3 });
    // trong lúc gửi, một lần lưu thẻ ghi lại hàng chờ; không được làm rơi lượt đang gửi
    cloud.saveProgress({ ...fresh(), cards: { 4: { reps: 1, lastReviewed: 40 } } });
    await sending;
    await tick();
    const box = await readOutbox("A");
    expect(box.rev.map((r) => r.t)).toEqual([40]);
    expect(Object.keys(box.cards)).toEqual(["4"]);
  });
});
