import { describe, it, expect } from "vitest";
import { cardTime, mergeCards, diffReviews, pickSettings } from "../src/lib/syncMerge";

const m = (entries) => new Map(entries.map(([id, time, card = { id }]) => [id, { card, time }]));

describe("cardTime", () => {
  it("đọc số, chuỗi ngày và thiếu trường", () => {
    expect(cardTime({ updatedAt: 5 })).toBe(5);
    expect(cardTime({ last: "2026-01-01T00:00:00Z" })).toBe(Date.parse("2026-01-01T00:00:00Z"));
    expect(cardTime({})).toBe(0);
    expect(cardTime(null)).toBe(0);
  });
});

describe("mergeCards", () => {
  it("thẻ chỉ có một phía thì chép sang phía kia", () => {
    const r = mergeCards(m([["a", 1]]), m([["b", 2]]));
    expect(r.toRemote.map((x) => x.wordId)).toEqual(["a"]);
    expect(r.toLocal.map((x) => x.wordId)).toEqual(["b"]);
  });

  it("bản mới hơn thắng, bằng nhau thì bỏ qua", () => {
    const r = mergeCards(
      m([["a", 10], ["b", 5], ["c", 7]]),
      m([["a", 5], ["b", 10], ["c", 7]])
    );
    expect(r.toRemote.map((x) => x.wordId)).toEqual(["a"]);
    expect(r.toLocal.map((x) => x.wordId)).toEqual(["b"]);
  });

  it("đồng bộ hai lần liên tiếp không tạo thay đổi mới", () => {
    const same = m([["a", 3], ["b", 4]]);
    const r = mergeCards(same, m([["a", 3], ["b", 4]]));
    expect(r.toRemote).toHaveLength(0);
    expect(r.toLocal).toHaveLength(0);
  });
});

describe("diffReviews", () => {
  it("khử trùng theo wordId + ts", () => {
    const local = [{ wordId: "a", ts: 1 }, { wordId: "a", ts: 2 }];
    const remote = [{ wordId: "a", ts: 2 }, { wordId: "b", ts: 3 }];
    const r = diffReviews(local, remote);
    expect(r.toRemote).toEqual([{ wordId: "a", ts: 1 }]);
    expect(r.toLocal).toEqual([{ wordId: "b", ts: 3 }]);
  });
});

describe("pickSettings", () => {
  it("chọn bản mới hơn", () => {
    expect(pickSettings(null, null)).toBe("same");
    expect(pickSettings({ updatedAt: 1 }, null)).toBe("local");
    expect(pickSettings(null, { updatedAt: 1 })).toBe("remote");
    expect(pickSettings({ updatedAt: 2 }, { updatedAt: 1 })).toBe("local");
    expect(pickSettings({ updatedAt: 1 }, { updatedAt: 2 })).toBe("remote");
    expect(pickSettings({ updatedAt: 1 }, { updatedAt: 1 })).toBe("same");
  });
});
