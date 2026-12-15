// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const server = vi.hoisted(() => ({ offline: false, attempts: [], mistakes: {} }));
vi.mock("../src/lib/examStore", async (orig) => ({
  ...(await orig()),
  loadExamData: async () => {
    if (server.offline) throw new Error("mất mạng");
    return { sets: [], attempts: server.attempts, mistakes: server.mistakes };
  },
  saveAttempts: async (list) => void (server.attempts = list),
  saveMistakes: async (map) => void (server.mistakes = map),
}));

import { useExamData } from "../src/hooks/useExamData";

const unit = { id: "u1", questions: [{ id: "q1", answer: 0 }, { id: "q2", answer: 1 }] };

beforeEach(() => {
  server.offline = false;
  server.attempts = [{ t: 1 }, { t: 2 }];
  server.mistakes = { q1: { unitId: "u1", t: 1 }, old: { unitId: "u0", t: 1 } };
});

describe("useExamData — không ghi đè lịch sử trên máy chủ", () => {
  it("tải lịch sử lỗi rồi làm bài: lịch sử cũ còn nguyên, lượt mới được gộp khi có mạng", async () => {
    server.offline = true;
    const h = renderHook(() => useExamData(true));
    await waitFor(() => expect(h.result.current.ready).toBe(true));
    expect(h.result.current.loaded).toBe(false);

    await act(() => h.result.current.record({ t: 3 }, [unit], { q1: 0, q2: 0 })); // q1 đúng, q2 sai
    expect(h.result.current.attempts.map((a) => a.t)).toEqual([3]);
    expect(server.attempts.map((a) => a.t)).toEqual([1, 2]); // chưa đụng tới máy chủ

    server.offline = false;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(h.result.current.loaded).toBe(true));
    expect(server.attempts.map((a) => a.t)).toEqual([1, 2, 3]);
    expect(Object.keys(server.mistakes).sort()).toEqual(["old", "q2"]); // q1 làm đúng nên được bỏ
    expect(h.result.current.attempts).toHaveLength(3);
  });

  it("bình thường: hai lượt ghi liền nhau đều được giữ", async () => {
    const h = renderHook(() => useExamData(true));
    await waitFor(() => expect(h.result.current.ready).toBe(true));
    await act(() =>
      Promise.all([
        h.result.current.record({ t: 3 }, [unit], { q1: 0 }),
        h.result.current.record({ t: 4 }, [unit], { q2: 0 }),
      ])
    );
    expect(server.attempts.map((a) => a.t)).toEqual([1, 2, 3, 4]);
  });
});
