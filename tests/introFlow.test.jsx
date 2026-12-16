// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useState } from "react";

vi.mock("../src/lib/audio", () => ({ preloadAudio: () => {}, unlockAudio: () => {} }));

import { useStudySession } from "../src/hooks/useStudySession";
import { INTRO_GAP } from "../src/lib/constants";

const WORDS = [1, 2, 3, 4, 5, 6, 7].map((id) => ({
  id,
  word: `w${id}`,
  meaning: "x",
  example: `We use w${id} here.`,
}));

function setup(settings = {}) {
  const { result } = renderHook(() => {
    const [progress, setProgress] = useState({ cards: {}, stats: {}, settings });
    const wordById = new Map(WORDS.map((w) => [w.id, w]));
    const data = {
      cards: progress.cards,
      deck: WORDS,
      wordById,
      newWords: WORDS.filter((w) => !progress.cards[w.id]),
      dueQueue: WORDS.filter((w) => !progress.cards[w.id]),
      hardIds: [],
    };
    const study = useStudySession({
      data,
      progress,
      setProgress,
      today: "2026-06-10",
      speech: { speak: () => {}, autoSpeak: false, voiceMode: "browser" },
      deckId: "main",
      newLimit: 20,
      tab: "study",
      setTab: () => {},
      setToast: () => {},
    });
    return { progress, study };
  });
  return result;
}
const rate = (r, k) => {
  act(() => r.current.study.commit(k));
  act(() => vi.advanceTimersByTime(300));
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("từ mới: bước 1 xem & nghe, bước 2 tự kiểm tra", () => {
  it("lần đầu chỉ giới thiệu: thẻ tự lật, không ghi lịch, hẹn kiểm tra lại sau INTRO_GAP thẻ", () => {
    const r = setup();
    act(() => r.current.study.startStudy("due"));
    expect(r.current.study.isIntro).toBe(true);
    expect(r.current.study.showAnswer).toBe(true);
    rate(r, "good");
    expect(r.current.progress.cards[1]).toBeUndefined(); // chưa đổi lịch
    expect(r.current.progress.stats["2026-06-10"]).toBeUndefined();
    const s = r.current.study.session;
    expect(s.length).toBe(WORDS.length + 1);
    expect(s[r.current.study.index]).toBe(2);
    expect(s.indexOf(1, 1)).toBe(1 + INTRO_GAP); // thẻ 1 quay lại sau INTRO_GAP thẻ khác
  });

  it("lần gặp thứ hai là bài kiểm tra: ẩn đáp án và chấm mới đổi lịch, tính là từ mới", () => {
    const r = setup();
    act(() => r.current.study.startStudy("due"));
    for (let i = 0; i < INTRO_GAP + 1; i++) rate(r, "good"); // xem w1..w5 (+ w6)
    // tới lượt w1 lần hai
    const cur = r.current.study.session[r.current.study.index];
    expect(cur).toBe(1);
    expect(r.current.study.isIntro).toBe(false);
    expect(r.current.study.showAnswer).toBe(false);
    rate(r, "good");
    expect(r.current.progress.cards[1]).toBeTruthy();
    expect(r.current.progress.stats["2026-06-10"]).toMatchObject({ reviewed: 1, newLearned: 1 });
  });

  it("\"Đã biết từ này\" bỏ qua bước xem và chấm ngay", () => {
    const r = setup();
    act(() => r.current.study.startStudy("due"));
    rate(r, "known");
    expect(r.current.progress.cards[1]).toBeTruthy();
    expect(r.current.study.session.length).toBe(WORDS.length); // không chèn thêm lượt kiểm tra
  });

  it("hoàn tác bước xem trả lại hàng đợi", () => {
    const r = setup();
    act(() => r.current.study.startStudy("due"));
    rate(r, "good");
    act(() => r.current.study.undoLast());
    expect(r.current.study.session).toEqual(WORDS.map((w) => w.id));
    expect(r.current.study.index).toBe(0);
    expect(r.current.study.isIntro).toBe(true);
  });

  it("tắt trong cài đặt (introNew: false) thì chấm ngay như cũ", () => {
    const r = setup({ introNew: false });
    act(() => r.current.study.startStudy("due"));
    expect(r.current.study.isIntro).toBe(false);
    rate(r, "good");
    expect(r.current.progress.cards[1]).toBeTruthy();
  });

  it("luyện tập (ôn lại) không có bước xem", () => {
    const r = setup();
    act(() => r.current.study.startStudy("all"));
    expect(r.current.study.isIntro).toBe(false);
  });

  it("chế độ hiển thị xoay vòng Anh→Việt → Nghe → Việt→Anh → Điền câu", () => {
    const r = setup({ introNew: false });
    expect(r.current.study.enVi).toBe(true);
    act(() => r.current.study.toggleDirection());
    expect(r.current.study.listen).toBe(true);
    act(() => r.current.study.toggleDirection());
    expect(r.current.study.direction).toBe("vi-en");
    act(() => r.current.study.toggleDirection());
    expect(r.current.study.cloze).toBe(true);
    act(() => r.current.study.toggleDirection());
    expect(r.current.study.enVi).toBe(true);
  });
});
