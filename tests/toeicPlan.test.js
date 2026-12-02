import { describe, it, expect } from "vitest";
import { daysUntil, paceForExam, REVIEW_BUFFER } from "../src/lib/plan";
import { orderNewWords, priorityOf } from "../src/lib/levels";
import { sameFamily } from "../src/lib/quiz";

const NOW = new Date(2026, 5, 10, 15, 30).getTime(); // 10/6/2026 15:30

describe("nhịp học theo ngày thi", () => {
  it("daysUntil tính theo ngày dương lịch", () => {
    expect(daysUntil("2026-06-10", NOW)).toBe(0);
    expect(daysUntil("2026-06-11", NOW)).toBe(1);
    expect(daysUntil("2026-09-08", NOW)).toBe(90);
    expect(daysUntil("", NOW)).toBeNull();
    expect(daysUntil("abc", NOW)).toBeNull();
  });
  const mk = (n, p) => Array.from({ length: n }, (_, i) => ({ id: i + p * 1000, word: `w${i}${p}`, p }));
  it("chia đều số từ còn lại cho các ngày học (trừ ngày ôn cuối)", () => {
    const unseen = [...mk(300, 1), ...mk(500, 2)];
    const pace = paceForExam({ examDate: "2026-07-10", unseen, goalTier: 1, now: NOW });
    expect(pace.daysLeft).toBe(30);
    expect(pace.remaining).toBe(300);
    expect(pace.perDay).toBe(Math.ceil(300 / (30 - REVIEW_BUFFER)));
    expect(pace.status).toBe("ok");
    const wide = paceForExam({ examDate: "2026-07-10", unseen, goalTier: 2, now: NOW });
    expect(wide.remaining).toBe(800);
  });
  it("các tình huống đặc biệt", () => {
    expect(paceForExam({ examDate: "2026-06-01", unseen: [], now: NOW }).status).toBe("past");
    expect(paceForExam({ examDate: "2026-09-01", unseen: [], now: NOW }).status).toBe("done");
    expect(paceForExam({ examDate: "2026-06-14", unseen: mk(100, 1), now: NOW }).status).toBe("late");
    expect(paceForExam({ examDate: "2026-06-30", unseen: mk(2000, 1), now: NOW }).status).toBe("heavy");
    expect(paceForExam({ examDate: undefined, unseen: [], now: NOW })).toBeNull();
  });
});

describe("thứ tự ưu tiên TOEIC", () => {
  it("ưu tiên 1 trước, rồi 2, rồi 3; từ TOEIC cốt lõi đứng đầu trong ưu tiên 1", () => {
    const ws = [
      { id: 1, word: "horse", p: 3, z: 5 },
      { id: 2, word: "plan", p: 2, z: 5 },
      { id: 3, word: "budget", p: 1, z: 4.5 },
      { id: 4, word: "invoice", p: 1, z: 3, src: "toeic" },
      { id: 5, word: "noprio", z: 5 }, // chưa gắn nhãn: coi như ưu tiên 2
    ];
    const out = orderNewWords(ws, "toeic").map((w) => w.word);
    expect(out[0]).toBe("invoice");
    expect(out[1]).toBe("budget");
    expect(out[out.length - 1]).toBe("horse");
    expect(priorityOf({})).toBe(2);
  });
});

describe("họ từ (đáp án nhiễu kiểu Part 5)", () => {
  it("nhận ra các dạng cùng gốc", () => {
    expect(sameFamily("success", "successful")).toBe(true);
    expect(sameFamily("successfully", "successful")).toBe(true);
    expect(sameFamily("employ", "employee")).toBe(true);
    expect(sameFamily("apply", "application")).toBe(false); // gốc chung quá ngắn ("appl" 4 chữ)
    expect(sameFamily("budget", "building")).toBe(false);
    expect(sameFamily("same", "same")).toBe(false);
  });
});
