import { describe, it, expect } from "vitest";
import { boostFromExam, mistakeWords } from "../src/lib/examWords";
import { startOfDay } from "../src/lib/utils";

const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 9, 0).getTime();
const q = (id, options, answer) => ({ id, options, answer, tags: [] });
const dict = { success: { id: 1, word: "success" }, successful: { id: 2, word: "successful" }, refund: { id: 3, word: "refund" } };
const lookup = (w) => dict[w] || null;

describe("mistakeWords", () => {
  it("lấy đáp án đúng và đáp án đã chọn của câu Part 5 sai, bỏ câu đúng / chưa trả lời / Part khác", () => {
    const units = [
      { part: 5, questions: [q("a", ["success", "successful", "successfully", "succeed"], 1), q("b", ["refund", "refunds"], 0), q("c", ["x", "y"], 0)] },
      { part: 7, questions: [q("d", ["alpha", "beta"], 0)] },
    ];
    const words = mistakeWords(units, { a: 0, b: 0, d: 1 });
    expect(words).toEqual(["successful", "success"]);
  });

  it("bỏ đáp án là cả câu dài", () => {
    const units = [{ part: 6, questions: [q("a", ["We will reply to you soon.", "Thanks"], 0)] }];
    expect(mistakeWords(units, { a: 1 })).toEqual(["thanks"]);
  });
});

describe("boostFromExam", () => {
  it("từ đã học hẹn muộn → ôn từ hôm nay; từ chưa học → lên đầu hàng từ mới", () => {
    const p = { cards: { 1: { dueAt: NOW + 5 * DAY, reps: 2 } }, settings: { newPerDay: 20 } };
    const r = boostFromExam(p, ["success", "refund", "nope"], lookup, NOW);
    expect(r.boosted).toEqual(["success", "refund"]);
    expect(r.progress.cards[1].dueAt).toBe(startOfDay(NOW));
    expect(r.progress.cards[1].reps).toBe(2);
    expect(r.progress.settings.boostIds).toEqual([3]);
    expect(r.progress.settings.newPerDay).toBe(20);
    expect(p.cards[1].dueAt).toBe(NOW + 5 * DAY); // không sửa bản gốc
  });

  it("thẻ đã đến hạn và từ đã nằm trong danh sách ưu tiên thì không đổi gì", () => {
    const p = { cards: { 1: { dueAt: startOfDay(NOW) } }, settings: { boostIds: [3] } };
    const r = boostFromExam(p, ["success", "refund"], lookup, NOW);
    expect(r.boosted).toEqual([]);
    expect(r.progress).toBe(p);
  });
});
