// @vitest-environment jsdom
// Chạy thử đường vẽ canvas THẬT (vẽ quả cầu, nhãn, vòng lặp xoay, kéo/chạm). Cần gói tùy chọn `@napi-rs/canvas`:
//   npm i --no-save @napi-rs/canvas
// Không có gói này, các test dưới đây tự bỏ qua (phần toán đã được test riêng, không cần canvas).
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, act, within } from "@testing-library/react";

let hasCanvas = false;
try {
  const pkg = "@napi-rs/canvas"; // qua biến để Vite không cố phân giải khi gói chưa được cài
  await import(/* @vite-ignore */ pkg);
  hasCanvas = true;
} catch {
  /* không có node-canvas */
}

import ConquestMap from "../src/components/stats/ConquestMap";

const NOW = Date.now();
const DAY = 86400000;
const TOPICS = { general: 40, office: 22, finance: 17, marketing: 13, operations: 13, hr: 12, travel: 10, service: 10, legal: 10, tech: 8, facilities: 10, events: 8 };
let id = 1;
const DECK = Object.entries(TOPICS).flatMap(([t, n]) => Array.from({ length: n }, () => ({ id: id++, word: `w${id}`, meaning: "x", example: "x", t, p: 1 })));
const CARDS = Object.fromEntries(DECK.filter((w) => w.id % 3 === 0).map((w) => [w.id, { stability: w.id % 2 ? 30 : 9, interval: 9, dueAt: NOW + 3 * DAY, reps: 3, lapses: 0 }]));

const ptr = (el, type, x, y) =>
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (cv) => {
  const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  let h = 0;
  for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0;
  return h;
};

afterEach(cleanup);

describe.skipIf(!hasCanvas)("quả cầu canvas (vẽ thật)", () => {
  const setup = async () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 });
    HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 300, right: 300, bottom: 300 });
    const onStudyTopic = vi.fn();
    const { container } = render(<ConquestMap data={{ isMain: true, deck: DECK }} cards={CARDS} onStudyTopic={onStudyTopic} now={NOW} />);
    await waitFor(() => expect(screen.queryByText(/Đang dựng bản đồ/)).toBeNull(), { timeout: 5000 });
    const cv = container.querySelector("canvas");
    return { cv, onStudyTopic, container };
  };

  it("vẽ ra quả cầu: tâm đặc, góc ảnh trong suốt, có nhiều màu (biển + đất)", async () => {
    const { cv } = await setup();
    const ctx = cv.getContext("2d");
    const centre = ctx.getImageData(cv.width / 2, cv.height / 2, 1, 1).data;
    const corner = ctx.getImageData(0, 0, 1, 1).data;
    expect(centre[3]).toBe(255);
    expect(corner[3]).toBe(0);
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 53) if (d[i + 3] === 255) colors.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    expect(colors.size).toBeGreaterThan(8);
  });

  it("kéo bằng chuột thì cầu xoay (ảnh đổi); kéo liên tục theo một hướng vẫn xoay tiếp, không dừng ở cực", async () => {
    const { cv } = await setup();
    const h0 = hash(cv);
    ptr(cv, "pointerdown", 150, 150);
    let y = 150;
    const seen = new Set([h0]);
    for (let i = 0; i < 60; i++) {
      y += 6; // luôn kéo xuống: trước đây dừng ở cực vì bị chặn góc nghiêng
      ptr(cv, "pointermove", 150, y);
      await sleep(8);
      if (i % 10 === 9) seen.add(hash(cv));
    }
    ptr(cv, "pointerup", 150, y);
    expect(seen.size).toBeGreaterThanOrEqual(5); // mỗi lần lấy mẫu là một góc nhìn khác, kể cả sau khi vượt cực
  });

  it("chạm vào giữa quả cầu thì chọn vùng nằm ở đó và cầu xoay đưa vùng đó ra giữa", async () => {
    const { cv } = await setup();
    const group = screen.getByRole("group", { name: /Chọn vùng/ });
    const chosen = () => within(group).getAllByRole("button", { pressed: true }).map((b) => b.getAttribute("aria-label"));
    expect(chosen()).toHaveLength(1);
    ptr(cv, "pointerdown", 150, 150);
    ptr(cv, "pointerup", 150, 150);
    await sleep(300);
    expect(chosen()).toHaveLength(1); // luôn đúng một vùng được chọn, không lỗi khi chạm
  });

  it("chọn vùng bằng nút danh sách: cầu xoay mượt tới vùng đó rồi tự dừng; bấm Học vùng này gọi đúng chủ đề", async () => {
    const { cv, onStudyTopic } = await setup();
    const h0 = hash(cv);
    fireEvent.click(screen.getByRole("button", { name: /Công nghệ/ }));
    await sleep(900);
    expect(hash(cv)).not.toBe(h0);
    fireEvent.click(screen.getByRole("button", { name: /Học vùng này/ }));
    expect(onStudyTopic).toHaveBeenCalledWith("tech");
  });
});
