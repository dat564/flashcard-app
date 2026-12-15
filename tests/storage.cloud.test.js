// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

// Máy chủ giả: ghi lại mọi lệnh; `net.gate` giữ lệnh đang chạy, `net.fail` giả mất mạng.
const net = vi.hoisted(() => ({ calls: [], fail: false, gate: null }));
vi.mock("../src/lib/supabaseClient", () => {
  const query = (table) => {
    const call = { table, op: "select", eq: {} };
    const q = {
      select: () => q,
      order: () => q,
      range: () => q,
      maybeSingle: () => ((call.single = true), q),
      upsert: (rows) => ((call.op = "upsert"), (call.rows = rows), q),
      delete: () => ((call.op = "delete"), q),
      eq: (k, v) => ((call.eq[k] = v), q),
      in: (k, v) => ((call.in = v), q),
      then: (ok, bad) =>
        (async () => {
          if (call.op !== "select" && net.gate) await net.gate;
          if (net.fail) return { data: null, error: new Error("mất mạng") };
          net.calls.push(call);
          return { data: call.single ? null : [], error: null };
        })().then(ok, bad),
    };
    return q;
  };
  return { supabase: { from: query } };
});

import * as cloud from "../src/lib/storageCloud";

const fresh = () => ({ cards: {}, stats: {}, lists: [], settings: {} });
const writes = (table) => net.calls.filter((c) => c.table === table && c.op !== "select");
const gate = () => {
  let open;
  net.gate = new Promise((r) => (open = r));
  return () => {
    net.gate = null;
    open();
  };
};

beforeEach(async () => {
  net.fail = false;
  net.gate = null;
  await cloud.loadFromServer("A", fresh);
  net.calls.length = 0;
});

describe("lưu tiến độ lên tài khoản", () => {
  it("chỉ ghi thẻ thay đổi, xóa thẻ bị bỏ, không đổi thì không gọi mạng", async () => {
    const base = { ...fresh(), cards: { 1: { reps: 1 }, 2: { reps: 1 } } };
    await cloud.saveProgress(base);
    net.calls.length = 0;
    await cloud.saveProgress(base);
    expect(net.calls).toEqual([]);
    await cloud.saveProgress({ ...base, cards: { 2: { reps: 5 } } });
    expect(writes("cards").map((c) => [c.op, c.rows?.map((r) => r.word_id) ?? c.in])).toEqual([
      ["upsert", ["2"]],
      ["delete", ["1"]],
    ]);
  });

  it("mất mạng: báo lỗi, có mạng lại thì gửi đủ nhật ký ôn", async () => {
    net.fail = true;
    await cloud.logReview({ c: 1, t: 10, g: 3 });
    expect(cloud.getSaveState()).toBe("error");
    net.fail = false;
    expect(await cloud.flushSaves()).toBe(true);
    expect(writes("reviews")[0].rows.map((r) => r.ts)).toEqual([10]);
  });

  it("hoàn tác lúc mất mạng: lệnh xóa được gửi lại khi có mạng", async () => {
    await cloud.logReview({ c: 1, t: 10, g: 3 });
    net.calls.length = 0;
    net.fail = true;
    await cloud.removeReview(1, 10);
    expect(cloud.getSaveState()).toBe("error");
    net.fail = false;
    expect(await cloud.flushSaves()).toBe(true);
    expect(writes("reviews").map((c) => [c.op, c.eq.word_id, c.eq.ts])).toEqual([["delete", "1", 10]]);
  });

  it("xóa toàn bộ nhật ký lúc mất mạng: gửi lại trước các lượt ôn mới, không xóa nhầm lượt mới", async () => {
    net.fail = true;
    await cloud.clearReviews();
    await cloud.logReview({ c: 2, t: 20, g: 3 });
    net.fail = false;
    expect(await cloud.flushSaves()).toBe(true);
    expect(writes("reviews").map((c) => c.op)).toEqual(["delete", "upsert"]);
  });

  it("đổi tài khoản khi lệnh cũ còn treo rồi lỗi: nhật ký của A không lọt sang B", async () => {
    const open = gate();
    const pending = cloud.logReview({ c: 1, t: 10, g: 3 }); // A đang gửi
    await Promise.resolve();
    await cloud.loadFromServer("B", fresh);
    net.fail = true;
    open();
    await pending;
    net.fail = false;
    net.calls.length = 0;
    expect(cloud.getSaveState()).toBe("saved");
    await cloud.flushSaves();
    expect(writes("reviews")).toEqual([]);
  });

  it("nhập nhật ký: bỏ qua dòng hỏng", async () => {
    expect(await cloud.importReviews([null, { c: 1, t: 5, g: 3 }, { c: 1, t: 5, g: 3 }])).toBe(1);
  });
});
