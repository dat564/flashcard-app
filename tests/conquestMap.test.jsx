// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { useState } from "react";

vi.mock("../src/lib/audio", () => ({ preloadAudio: () => {}, unlockAudio: () => {} }));

import { useStudySession } from "../src/hooks/useStudySession";
import { topicMastery, overallMastery, weakestRegion, wordLevel, starsOf } from "../src/lib/mastery";
import ConquestMap from "../src/components/stats/ConquestMap";
import { axisAngle, identity, levelRotation, matMul, orthonormalize, rotAxis, transpose, apply } from "../src/lib/globe";
import { buildWorld, sampleWorld } from "../src/lib/worldmap";
import { makePalette, pickRegion, projectPoint, renderGlobe } from "../src/lib/globeRender";

afterEach(cleanup); // tránh DOM của test trước còn sót lại
HTMLCanvasElement.prototype.getContext = () => null; // jsdom không có canvas: bộ vẽ tự bỏ qua

const NOW = Date.now();
const DAY = 86400000;
const mk = (id, t) => ({ id, word: `w${id}`, meaning: "x", example: `We use w${id} here.`, t, p: 1 });
const card = (stability, extra = {}) => ({ stability, interval: stability, dueAt: NOW + 5 * DAY, reps: 3, lapses: 0, ...extra });

const DECK = [mk(1, "finance"), mk(2, "finance"), mk(3, "finance"), mk(4, "finance"), mk(5, "travel"), mk(6, "travel")];

describe("mức chinh phục theo chủ đề", () => {
  it("phân mức nhớ của từ theo stability", () => {
    expect(wordLevel(undefined)).toBe("new");
    expect(wordLevel(card(2))).toBe("learning");
    expect(wordLevel(card(7))).toBe("solid");
    expect(wordLevel(card(30))).toBe("mastered");
    expect(wordLevel({ interval: 25, reps: 4 })).toBe("mastered"); // thẻ cũ chưa có stability
    expect(starsOf(0.1)).toBe(0);
    expect(starsOf(0.5)).toBe(2);
    expect(starsOf(0.9)).toBe(3);
  });

  it("tính từng vùng, số thẻ đến hạn, tổng quan và vùng yếu nhất", () => {
    const cards = {
      1: card(30), // thuộc
      2: card(10), // vững
      3: card(1, { dueAt: NOW - DAY }), // đang học, đã đến hạn
      5: card(30),
      6: card(25),
    };
    const rows = topicMastery(DECK, cards, NOW);
    const fin = rows.find((r) => r.code === "finance");
    const trv = rows.find((r) => r.code === "travel");
    expect(rows.map((r) => r.code)).toEqual(["finance", "travel"]); // chỉ vùng có từ
    expect(fin).toMatchObject({ total: 4, new: 1, learning: 1, solid: 1, mastered: 1, learned: 3, due: 1 });
    expect(fin.pct).toBeCloseTo((0.25 + 0.6 + 1) / 4);
    expect(trv.pct).toBe(1);
    expect(trv.stars).toBe(3);
    const all = overallMastery(rows);
    expect(all.total).toBe(6);
    expect(all.conquered).toBe(1);
    expect(weakestRegion(rows, 2).code).toBe("finance");
    expect(weakestRegion(rows, 5)).toBeNull(); // chưa đủ từ đã học để kết luận
  });

  it("quả địa cầu: chọn vùng chỉ cập nhật chi tiết, bấm \"Học vùng này\" mới mở phiên học đúng chủ đề", () => {
    const onStudyTopic = vi.fn();
    const data = { isMain: true, deck: DECK };
    render(<ConquestMap data={data} cards={{ 1: card(30), 2: card(30) }} onStudyTopic={onStudyTopic} now={NOW} />);
    expect(screen.getByText(/Bản đồ chinh phục/)).toBeTruthy();
    // dữ liệu thử có 2 chủ đề → 2 nút chọn vùng
    const group = screen.getByRole("group", { name: /Chọn vùng/ });
    expect(group.querySelectorAll("button")).toHaveLength(2);
    const travel = screen.getByRole("button", { name: /Du lịch/ });
    fireEvent.click(travel);
    expect(travel.getAttribute("aria-pressed")).toBe("true");
    expect(onStudyTopic).not.toHaveBeenCalled(); // chọn vùng chưa học ngay
    fireEvent.click(screen.getByRole("button", { name: /Học vùng này/ }));
    expect(onStudyTopic).toHaveBeenCalledWith("travel");
  });

  it("hiện canvas quả cầu, nút dừng/bật tự xoay, và không lỗi khi môi trường không có canvas", () => {
    const data = { isMain: true, deck: DECK };
    const { container } = render(<ConquestMap data={data} cards={{}} onStudyTopic={() => {}} now={NOW} />);
    expect(container.querySelector("canvas.globe-canvas")).toBeTruthy();
    const spin = screen.getByRole("button", { name: /xoay/i });
    const was = spin.getAttribute("aria-pressed");
    fireEvent.click(spin);
    expect(spin.getAttribute("aria-pressed")).not.toBe(was);
  });

  it("không hiện bản đồ ở danh sách riêng", () => {
    const { container } = render(<ConquestMap data={{ isMain: false, deck: DECK }} cards={{}} onStudyTopic={() => {}} />);
    expect(container.innerHTML).toBe("");
  });
});

function setup({ settings = {}, speech = {}, cardsInit = {} } = {}) {
  const speak = vi.fn();
  const { result } = renderHook(() => {
    const [progress, setProgress] = useState({ cards: cardsInit, stats: {}, settings });
    const wordById = new Map(DECK.map((w) => [w.id, w]));
    const unseen = DECK.filter((w) => !progress.cards[w.id]);
    const data = { cards: progress.cards, deck: DECK, wordById, newWords: unseen, dueQueue: unseen, hardIds: [] };
    const toast = [];
    const study = useStudySession({
      data, progress, setProgress, today: "2026-06-10",
      speech: { speak, autoSpeak: false, voiceMode: "browser", ...speech },
      deckId: "main", newLimit: 20, tab: "study", setTab: () => {}, setToast: (m) => toast.push(m),
    });
    return { progress, study, toast };
  });
  return { r: result, speak };
}

describe("học theo vùng (Bản đồ chinh phục)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("startTopic chỉ gồm thẻ đến hạn của chủ đề, rồi từ mới của chủ đề đó", () => {
    const { r } = setup({ cardsInit: { 1: card(1, { dueAt: NOW - DAY }), 5: card(1, { dueAt: NOW - DAY }) } });
    act(() => r.current.study.startTopic("finance"));
    expect(r.current.study.session).toEqual([1, 2, 3, 4]); // thẻ 1 đến hạn trước, rồi từ mới 2,3,4; không có từ du lịch
    expect(r.current.study.practice).toBe(false); // phiên thật: có đổi lịch
  });

  it("vùng không còn gì để học thì báo và không mở phiên", () => {
    const { r } = setup({ cardsInit: { 5: card(30), 6: card(30) } });
    act(() => r.current.study.startTopic("travel"));
    expect(r.current.study.session).toEqual([]);
    expect(r.current.toast.at(-1)).toMatch(/chưa có thẻ/);
  });

  // Lỗi từng gặp: isPractice dùng trước khi khai báo → ném ReferenceError khi bật tự phát âm ở chế độ Việt→Anh
  it("bật tự phát âm + chế độ Việt→Anh / Điền câu vẫn bắt đầu học được", () => {
    const { r, speak } = setup({ speech: { autoSpeak: true } });
    act(() => r.current.study.toggleDirection()); // vi-en
    expect(() => act(() => r.current.study.startStudy("due"))).not.toThrow();
    expect(r.current.study.session.length).toBeGreaterThan(0);
    expect(speak).toHaveBeenCalled(); // từ mới đầu tiên là thẻ giới thiệu: đọc ngay
  });
});

describe("xoay tự do (không bị khóa ở cực)", () => {
  const det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);

  it("kéo mãi một chiều: hàng nghìn bước vẫn là phép xoay hợp lệ, đúng tổng góc", () => {
    for (const axis of [[1, 0, 0], [0, 1, 0], [0.6, 0.8, 0]]) {
      let M = identity();
      const step = 0.01;
      for (let i = 0; i < 3000; i++) {
        M = matMul(rotAxis(axis, step), M);
        if (i % 40 === 0) M = orthonormalize(M);
      }
      expect(det(M)).toBeCloseTo(1, 6);
      // tổng góc 30 rad ≡ 30 mod 2π
      expect(M).toEqual(expect.arrayContaining([expect.any(Number)]));
      const expected = rotAxis(axis, 30);
      M.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 4));
    }
  });

  it("axisAngle là nghịch đảo của rotAxis, kể cả gần 180°", () => {
    for (const [axis, ang] of [[[0, 1, 0], 0.7], [[1, 0, 0], 2.9], [[0.6, 0, 0.8], 3.14], [[0, 0, 1], 0]]) {
      const r = axisAngle(rotAxis(axis, ang));
      expect(r.angle).toBeCloseTo(ang, 3);
      if (ang > 0.01) axis.forEach((v, i) => expect(Math.abs(r.axis[i] - v)).toBeLessThan(0.02));
    }
  });

  it("levelRotation đưa điểm ra đúng giữa mặt trước", () => {
    for (const c of [[0, 0, 1], [1, 0, 0], [0.3, 0.8, -0.5], [0, 1, 0], [-0.6, -0.5, 0.62]]) {
      const l = Math.hypot(...c);
      const u = c.map((v) => v / l);
      const v = apply(levelRotation(u), u);
      expect(v[0]).toBeCloseTo(0, 6);
      expect(v[1]).toBeCloseTo(0, 6);
      expect(v[2]).toBeCloseTo(1, 6);
    }
    const M = levelRotation([0.3, 0.5, 0.81]);
    matMul(M, transpose(M)).forEach((v, i) => expect(v).toBeCloseTo(identity()[i], 6)); // M là ma trận trực chuẩn
  });
});

describe("bản đồ thế giới theo số từ", () => {
  const weights = [328, 172, 129, 99, 99, 96, 78, 78, 77, 62, 61, 59];
  const world = buildWorld(weights);
  const sum = weights.reduce((a, b) => a + b, 0);

  it("diện tích mỗi vùng tỉ lệ với số từ (sai lệch nhỏ), đất chiếm khoảng 42% mặt cầu, còn lại là biển", () => {
    expect(world.landFraction).toBeGreaterThan(0.36);
    expect(world.landFraction).toBeLessThan(0.48);
    const perWord = world.regions.map((r, i) => r.areaFraction / (weights[i] / sum));
    const mean = perWord.reduce((a, b) => a + b, 0) / perWord.length;
    perWord.forEach((x) => expect(Math.abs(x - mean) / mean).toBeLessThan(0.12));
    // vùng nhiều từ nhất phải to nhất, ít từ nhất phải nhỏ nhất
    const area = world.regions.map((r) => r.areaFraction);
    expect(area.indexOf(Math.max(...area))).toBe(0);
    expect(area.indexOf(Math.min(...area))).toBeGreaterThanOrEqual(9);
  });

  it("hai cực là biển: không có vùng đất nào bị bản đồ phẳng làm méo ở cực", () => {
    expect(sampleWorld(world, 0, 1, 0).ratio).toBeGreaterThanOrEqual(1);
    expect(sampleWorld(world, 0, -1, 0).ratio).toBeGreaterThanOrEqual(1);
    expect(world.lights).toBeInstanceOf(Uint8Array);
    expect(Math.max(...world.lights)).toBeGreaterThan(150); // có cụm đèn sáng
  });

  it("ổn định giữa các lần dựng, tâm vùng là vector đơn vị và nằm trong đất của chính nó", () => {
    expect(buildWorld(weights).ratio).toEqual(world.ratio);
    world.regions.forEach((r, i) => {
      expect(Math.hypot(...r.centroid)).toBeCloseTo(1, 5);
      const s = sampleWorld(world, ...r.centroid);
      if (s.ratio < 1) expect(s.idx).toBe(i);
    });
  });
});

describe("vẽ quả cầu", () => {
  const weights = [300, 150, 100, 80];
  const world = buildWorld(weights);
  const regions = weights.map((_, i) => ({ pct: [0.5, 0.2, 0, 1][i], learned: [1, 1, 0, 1][i], stars: [1, 0, 0, 3][i] }));
  const pal = makePalette({ surface: "#ffffff", accent: "#4f46e5" });
  const N = 64;
  const frame = (M, sel = -1) => {
    const buf = new Uint32Array(N * N);
    renderGlobe({ world, M, N, buf, pal, regions, sel });
    return buf;
  };

  it("chỉ tô trong hình tròn, ngoài hình tròn trong suốt; xoay khác hướng cho ảnh khác nhau", () => {
    const a = frame(identity());
    expect(a[0]).toBe(0); // góc ảnh ngoài hình cầu
    expect(a[(N / 2) * N + N / 2] >>> 24).toBe(255); // tâm: đặc
    const b = frame(rotAxis([0, 1, 0], 1.2));
    expect(b).not.toEqual(a);
    expect(frame(identity())).toEqual(a); // cùng đầu vào → cùng ảnh
  });

  it("chế độ tối: mọi vùng đất đều có đèn thành phố (trang trí, không phụ thuộc chinh phục); chế độ sáng không có đèn", () => {
    const dark = makePalette({ surface: "#12141f", accent: "#8b84ff" });
    const M = levelRotation(world.regions[0].centroid);
    const warm = (rs, pal) => {
      const n = 160, buf = new Uint32Array(n * n);
      renderGlobe({ world, M, N: n, buf, pal, regions: rs, sel: -1 });
      let c = 0;
      for (const px of buf) {
        const r = px & 255, g = (px >> 8) & 255, b = (px >> 16) & 255;
        if (px >>> 24 === 255 && r > 190 && g > 140 && b < 175) c++; // vàng ấm: màu ánh đèn
      }
      return c;
    };
    const conquered = weights.map(() => ({ pct: 1, learned: 1, stars: 3 }));
    const unexplored = weights.map(() => ({ pct: 0, learned: 0, stars: 0 }));
    const a = warm(conquered, dark), b = warm(unexplored, dark);
    expect(a).toBeGreaterThan(20);
    expect(b).toBeGreaterThan(20); // vùng chưa khám phá vẫn có đèn
    expect(Math.abs(a - b) / Math.max(a, b)).toBeLessThan(0.35); // số đèn gần như nhau, không do mức chinh phục
    expect(makePalette({ surface: "#ffffff", accent: "#4f46e5" }).lights).toBeNull();
  });

  it("chọn vùng thì ảnh đổi (có viền nổi bật)", () => {
    const M = levelRotation(world.regions[0].centroid);
    expect(frame(M, 0)).not.toEqual(frame(M, -1));
  });

  it("chạm vào giữa vùng thì chọn đúng vùng; chạm ra ngoài hình cầu hoặc biển xa thì không chọn gì", () => {
    world.regions.forEach((r, i) => {
      const M = levelRotation(r.centroid);
      expect(pickRegion(world, M, 0, 0)).toBe(i); // vùng nằm chính giữa
    });
    expect(pickRegion(world, identity(), 1.2, 0)).toBe(-1);
    const [x, y, z] = projectPoint(identity(), world.regions[0].centroid);
    expect(z).toBeLessThanOrEqual(1);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
  });
});
