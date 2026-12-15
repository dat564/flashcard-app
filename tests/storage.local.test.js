// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  initStorage,
  loadProgress,
  saveProgress,
  storageInfo,
  logReview,
  removeReview,
  getReviews,
  importReviews,
  clearReviews,
  __resetStorageForTests,
} from "../src/lib/storage";

const card = (t, x = {}) => ({ lastReviewed: t, reps: 1, interval: 3, dueAt: t + 1, ...x });

beforeEach(() => {
  __resetStorageForTests();
  localStorage.clear();
});

describe("lưu tiến độ trên trình duyệt (AUTH_ENABLED = false)", () => {
  it("lần đầu: tiến độ mới với cài đặt mặc định", async () => {
    expect(await initStorage()).toBe("local");
    expect(storageInfo().backend).toBe("local");
    const p = loadProgress();
    expect(p.cards).toEqual({});
    expect(p.settings.newPerDay).toBe(20);
  });

  it("lưu rồi nạp lại", async () => {
    await initStorage();
    await saveProgress({ ...loadProgress(), cards: { 1: card(100), abc: card(200) }, settings: { newPerDay: 30, retention: 0.93 } });
    const q = loadProgress();
    expect(Object.keys(q.cards).sort()).toEqual(["1", "abc"]);
    expect(q.cards[1].lastReviewed).toBe(100);
    expect(q.settings).toEqual({ newPerDay: 30, retention: 0.93 });
  });
});

describe("nhật ký ôn (localStorage)", () => {
  beforeEach(() => initStorage());

  it("ghi, đọc theo thời gian, hoàn tác", async () => {
    await logReview({ c: 5, t: 300, g: 3 });
    await logReview({ c: 5, t: 100, g: 1 });
    await logReview({ c: 6, t: 200, g: 3 });
    expect((await getReviews()).map((r) => r.t)).toEqual([100, 200, 300]);
    await removeReview(6, 200);
    expect((await getReviews()).map((r) => r.t)).toEqual([100, 300]);
    await removeReview(5, 999); // không tồn tại → không lỗi
    expect(await getReviews()).toHaveLength(2);
  });

  it("nhập: bỏ dòng trùng và dòng không hợp lệ", async () => {
    await logReview({ c: 1, t: 10, g: 3 });
    const added = await importReviews([
      { c: "1", t: 10, g: 3 }, // trùng
      { c: 2, t: 20, g: 1 },
      { c: 3, t: 30, g: 2 }, // g không hợp lệ
      { t: 40, g: 3 }, // thiếu c
      null,
    ]);
    expect(added).toBe(1);
    expect(await getReviews()).toHaveLength(2);
    expect(await importReviews("rác")).toBe(0);
  });

  it("xóa toàn bộ", async () => {
    await logReview({ c: 1, t: 1, g: 3 });
    await clearReviews();
    expect(await getReviews()).toEqual([]);
  });
});
