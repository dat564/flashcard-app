// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, renderHook, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { useState } from "react";

vi.mock("../src/lib/audio", () => ({ preloadAudio: () => {}, unlockAudio: () => {} }));

import { useStudySession } from "../src/hooks/useStudySession";
import { useQuiz } from "../src/hooks/useQuiz";
import { buildBlankPool } from "../src/lib/quiz";
import SessionView from "../src/components/study/SessionView";

const TODAY = "2026-06-10";
const WORDS = ["invoice", "receipt", "refund", "budget"].map((word, i) => ({
  id: i + 1,
  word,
  pos: "n.",
  meaning: `nghĩa${i + 1}`,
  example: `Please check the ${word} today.`,
}));
const speak = vi.fn();
let api;

function Harness({ autoSpeak = false }) {
  const [progress, setProgress] = useState({ cards: {}, stats: {}, settings: { introNew: false } });
  const data = {
    cards: progress.cards,
    deck: WORDS,
    wordById: new Map(WORDS.map((w) => [w.id, w])),
    newWords: WORDS,
    dueQueue: WORDS,
    hardIds: [],
  };
  const speech = { speak, autoSpeak, voiceMode: "browser" };
  const study = useStudySession({
    data, progress, setProgress, today: TODAY, speech, deckId: "main", newLimit: 20,
    tab: "study", setTab: () => {}, setToast: () => {},
  });
  api = { study, progress };
  return study.current ? <SessionView study={study} data={data} speech={speech} /> : null;
}
const start = (toggles, props) => {
  render(<Harness {...props} />);
  for (let i = 0; i < toggles; i++) act(() => api.study.toggleDirection());
  act(() => api.study.startStudy("due"));
};
const type = (v) => {
  const input = screen.getByLabelText("Gõ từ tiếng Anh");
  fireEvent.change(input, { target: { value: v } });
  fireEvent.submit(input.form);
};
const front = () => document.querySelector(".swipe.top .front").textContent;

beforeEach(() => {
  vi.useFakeTimers();
  speak.mockClear();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Nghe → nghĩa", () => {
  it("không lộ chữ ở mặt trước và đọc mỗi thẻ đúng một lần dù tắt tự đọc", () => {
    start(1);
    expect(front()).not.toContain("invoice");
    expect(front()).not.toContain("nghĩa1");
    expect(speak.mock.calls).toEqual([["invoice"]]);
    act(() => api.study.reveal());
    expect(speak).toHaveBeenCalledTimes(1);
    act(() => api.study.commit("good"));
    act(() => vi.advanceTimersByTime(300));
    expect(speak.mock.calls).toEqual([["invoice"], ["receipt"]]);
  });

  it("đổi sang chế độ nghe giữa phiên thì đọc thẻ đang mở", () => {
    start(0);
    expect(speak).not.toHaveBeenCalled();
    act(() => api.study.toggleDirection());
    expect(speak.mock.calls).toEqual([["invoice"]]);
  });
});

describe("gõ từ", () => {
  it("gõ đúng: lật thẻ, gợi ý Đã nhớ, chưa ghi lịch cho tới khi xác nhận", () => {
    start(2);
    type("invoice");
    expect(screen.getByText("Chính xác!")).toBeTruthy();
    expect(api.study.showAnswer).toBe(true);
    expect(document.activeElement.className).toContain("good");
    expect(api.progress.cards[1]).toBeUndefined();
    fireEvent.click(document.activeElement);
    act(() => vi.advanceTimersByTime(300));
    expect(api.progress.cards[1].reps).toBe(1);
    expect(screen.getByLabelText("Gõ từ tiếng Anh").value).toBe(""); // thẻ mới, ô trống
  });

  it("gõ sai hoặc bấm Không nhớ: gợi ý Chưa nhớ, vẫn đổi lại được", () => {
    start(2);
    type("banana");
    expect(document.activeElement.className).toContain("again");
    fireEvent.click(screen.getByText("Đã nhớ"));
    act(() => vi.advanceTimersByTime(300));
    expect(api.progress.cards[1].lapses).toBe(0);
    fireEvent.click(screen.getByText("Không nhớ"));
    expect(document.activeElement.className).toContain("again");
  });

  it("lật thẻ mà không gõ thì tự chấm như cũ; tắt gõ từ được ghi nhớ", () => {
    start(3);
    expect(front()).toContain("＿");
    act(() => api.study.reveal());
    expect(screen.queryByLabelText("Gõ từ tiếng Anh")).toBeNull();
    expect(document.querySelector(".suggest")).toBeNull();
    fireEvent.click(screen.getByText("Tắt gõ từ"));
    expect(api.study.typing).toBe(false);
    expect(localStorage.getItem("toeic-recall-typing")).toBe("0");
  });
});

describe("quiz sai kéo từ vào lịch ôn", () => {
  const setup = (cards, deck = WORDS) =>
    renderHook(() => {
      const [progress, setProgress] = useState({ cards, stats: {}, settings: {} });
      const quizApi = useQuiz({
        data: { blankPool: buildBlankPool(deck), deck, cards: progress.cards },
        setProgress, today: TODAY, speech: { speak, autoSpeak: false }, tab: "study",
        setToast: () => {}, beforeStart: () => {},
      });
      return { progress, ...quizApi };
    }).result;
  const answer = (r, right) => {
    act(() => r.current.startQuiz());
    const it = r.current.quiz.items[0];
    act(() => r.current.pickOption(it.options.findIndex((o) => (o === it.answer) === right)));
    return it;
  };
  const later = Date.now() + 10 * 86400000;
  const card = { reps: 3, interval: 10, ease: 2.5, lapses: 0, dueAt: later, lastReviewed: Date.now() };

  it("từ đã học: hẹn ôn từ hôm nay khi sai, giữ nguyên khi đúng", () => {
    const bad = setup({ 1: card });
    expect(answer(bad, false).id).toBe(1); // từ đã học được hỏi trước
    expect(bad.current.progress.cards[1].dueAt).toBeLessThanOrEqual(Date.now());
    expect(bad.current.progress.stats[TODAY].practiced).toBe(1);
    const good = setup({ 1: card });
    answer(good, true);
    expect(good.current.progress.cards[1]).toEqual(card);
  });

  it("từ chưa học: lên đầu hàng từ mới; từ của danh sách riêng thì không", () => {
    const r = setup({});
    const it = answer(r, false);
    expect(r.current.progress.settings.boostIds).toEqual([it.id]);
    const own = setup({}, WORDS.map((w) => ({ ...w, id: `l:${w.id}` })));
    answer(own, false);
    expect(own.current.progress.settings.boostIds).toBeUndefined();
    expect(own.current.quiz.boosted).toBeNull();
  });
});
