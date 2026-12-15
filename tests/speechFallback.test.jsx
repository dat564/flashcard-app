// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

const plays = [];
class FakeAudio {
  constructor(src = "") {
    this.src = src;
  }
  addEventListener() {}
  play() {
    plays.push(this.src);
    queueMicrotask(() => this.onplaying?.());
    return Promise.resolve();
  }
  pause() {}
}
vi.stubGlobal("Audio", FakeAudio);

import { loadWords } from "../src/lib/words";
import { useSpeech } from "../src/hooks/useSpeech";

const spoken = [];
let sy;
let fetchResult;
beforeEach(async () => {
  plays.length = 0;
  spoken.length = 0;
  localStorage.clear();
  await loadWords();
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(t) { this.text = t; } });
  sy = {
    speaking: false,
    pending: false,
    paused: false,
    cancel: vi.fn(),
    speak: (u) => spoken.push(u.text),
    getVoices: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  window.speechSynthesis = sy;
  fetchResult = () => new Promise(() => {}); // tra từ điển treo
  vi.stubGlobal("fetch", vi.fn(() => fetchResult()));
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 10, 10, 0));
});
afterEach(() => vi.useRealTimers());

const settle = (ms = 100) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("từ không có mp3 dựng sẵn", () => {
  it("lần đầu: đọc ngay bằng giọng trình duyệt, không chờ tra từ điển", async () => {
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speak("zorblax"));
    await settle(60); // chỉ đủ cho nhịp chờ sau cancel, không chờ 0,8 giây như trước
    expect(spoken).toEqual(["zorblax"]);
    expect(plays).toEqual([]);
  });

  it("tra từ điển ngầm; lần sau có file người đọc thì phát file", async () => {
    fetchResult = async () => ({ status: 200, ok: true, json: async () => [{ phonetics: [{ audio: "https://x.test/quillwick-us.mp3" }] }] });
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speak("quillwick"));
    await settle(200);
    expect(spoken).toEqual(["quillwick"]);
    spoken.length = 0;
    act(() => result.current.speak("quillwick"));
    await settle(200);
    expect(plays).toEqual(["https://x.test/quillwick-us.mp3"]);
    expect(spoken).toEqual([]);
  });

  it("tra từ điển lỗi: không gọi lại mạng dồn dập mỗi lần bấm", async () => {
    fetchResult = async () => ({ status: 500, ok: false });
    const { result } = renderHook(() => useSpeech());
    for (let i = 0; i < 4; i++) {
      act(() => result.current.speak("florpnik"));
      await settle(500);
    }
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(spoken.length).toBeGreaterThanOrEqual(3); // vẫn luôn đọc được bằng giọng trình duyệt
  });

  it("cụm từ / câu: đọc bằng giọng trình duyệt, không tra từ điển", async () => {
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speak("in advance of"));
    await settle(100);
    expect(spoken).toEqual(["in advance of"]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("giọng trình duyệt bền hơn", () => {
  it("đang đọc câu khác: huỷ rồi chờ một nhịp ngắn mới đọc câu mới (tránh bị nuốt)", async () => {
    sy.speaking = true;
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speakBrowser("hello there"));
    expect(spoken).toEqual([]);
    expect(sy.cancel).toHaveBeenCalled();
    await settle(80);
    expect(spoken).toEqual(["hello there"]);
  });

  it("câu bị nuốt (không bắt đầu, trình duyệt rảnh): tự thử lại đúng 1 lần", async () => {
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speakBrowser("swallowed"));
    await settle(10);
    expect(spoken).toEqual(["swallowed"]);
    await settle(1200);
    expect(spoken).toEqual(["swallowed", "swallowed"]);
    await settle(3000);
    expect(spoken).toHaveLength(2);
  });

  it("đã bắt đầu đọc thì không thử lại", async () => {
    sy.speak = (u) => {
      spoken.push(u.text);
      u.onstart?.();
    };
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speakBrowser("fine"));
    await settle(2000);
    expect(spoken).toEqual(["fine"]);
  });

  it("lần đọc mới thay lần cũ đang chờ", async () => {
    sy.speaking = true;
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speakBrowser("first one"));
    act(() => result.current.speakBrowser("second one"));
    await settle(200);
    expect(spoken).toEqual(["second one"]);
  });

  it("đang tạm dừng (paused) thì resume trước khi đọc", async () => {
    sy.paused = true;
    sy.resume = vi.fn();
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speakBrowser("wake up"));
    await settle(10);
    expect(sy.resume).toHaveBeenCalled();
  });
});
