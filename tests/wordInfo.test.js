import { describe, it, expect } from "vitest";
import { examplesOf, familyOf, pickExample } from "../src/lib/wordInfo";

const W = (id, word, z = 4) => ({ id, word, pos: "", z, example: `${word} example` });
const list = [W(1, "success", 5), W(2, "successful", 4.5), W(3, "successfully", 4), W(4, "succeed", 4.2), W(5, "refund"), W(6, "in advance")];

describe("familyOf", () => {
  it("trả về từ cùng họ, không gồm chính nó, phổ biến trước", () => {
    expect(familyOf(list[0], list).map((w) => w.word)).toEqual(["successful", "succeed", "successfully"]);
    expect(familyOf(list[2], list).map((w) => w.word)).toContain("success");
  });
  it("từ ngắn, cụm từ hoặc không có họ thì rỗng", () => {
    expect(familyOf(list[4], list)).toEqual([]);
    expect(familyOf(list[5], list)).toEqual([]);
  });
  it("tôn trọng giới hạn max", () => {
    expect(familyOf(list[0], list, 1)).toHaveLength(1);
  });
});

describe("examplesOf / pickExample", () => {
  it("không có dữ liệu bổ sung thì chỉ có câu gốc", () => {
    expect(examplesOf(list[4])).toEqual(["refund example"]);
    expect(pickExample(list[4], { reps: 7 })).toBe("refund example");
  });
  it("không có câu nào thì trả về chuỗi rỗng", () => {
    expect(pickExample({ word: "zzz" }, null)).toBe("");
  });
});

import { parseCol } from "../src/lib/wordInfo";
describe("parseCol", () => {
  it("tách cụm và nghĩa; thiếu nghĩa thì vi rỗng", () => {
    expect(parseCol("meet a deadline | kịp hạn chót")).toEqual({ en: "meet a deadline", vi: "kịp hạn chót" });
    expect(parseCol("on the agenda")).toEqual({ en: "on the agenda", vi: "" });
  });
});
