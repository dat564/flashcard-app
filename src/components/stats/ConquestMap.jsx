import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2, Users, Coins, Megaphone, Factory, Plane, ConciergeBell, Scale, Cpu, HardHat, Mic, BookOpen,
  Star, Compass, Pause, Play, Check,
} from "lucide-react";
import { overallMastery, topicMastery, weakestRegion } from "../../lib/mastery";
import { axisAngle, identity, levelRotation, matMul, orthonormalize, rotAxis, transpose } from "../../lib/globe";
import { DISK, makePalette, pickRegion, projectPoint, renderGlobe } from "../../lib/globeRender";
import { buildWorld } from "../../lib/worldmap";

const ICON = {
  office: Building2, hr: Users, finance: Coins, marketing: Megaphone, operations: Factory, travel: Plane,
  service: ConciergeBell, legal: Scale, tech: Cpu, facilities: HardHat, events: Mic, general: BookOpen,
};
// Tên ngắn để vừa trong vùng đất trên quả cầu
const SHORT = {
  office: "Văn phòng", hr: "Nhân sự", finance: "Tài chính", marketing: "Marketing", operations: "Sản xuất",
  travel: "Du lịch", service: "Dịch vụ", legal: "Pháp lý", tech: "Công nghệ", facilities: "Cơ sở VC",
  events: "Sự kiện", general: "Từ chung",
};
// Thứ tự chủ đề khi dựng bản đồ (cố định để mỗi chủ đề luôn nằm đúng một chỗ)
const LAYOUT = ["general", "office", "finance", "marketing", "operations", "hr", "travel", "service", "legal", "tech", "facilities", "events"];
const AUTO_SPEED = 0.17; // rad/giây khi tự xoay (≈ 10°/giây)
const IDLE_MS = 3500; // sau khi người dùng thao tác, chờ chừng này mới tự xoay lại
const EASE = 0.8; // giây: thời gian làm mượt khi tăng/giảm tốc
const MAX_OMEGA = 9; // rad/giây, chặn vung tay quá mạnh
const WORLD_CACHE = new Map();

const pct = (x) => Math.round(x * 100);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const norm3 = (v) => Math.hypot(v[0], v[1], v[2]);

function stateText(r) {
  if (r.stars === 3) return "Đã chinh phục";
  if (r.learned === 0) return "Chưa khám phá";
  return r.stars === 0 ? "Đang khám phá" : "Đang chiếm lĩnh";
}

function Stars({ n, size = 14 }) {
  return (
    <span className="stars" role="img" aria-label={`${n} trên 3 sao`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} size={size} className={i < n ? "on" : ""} aria-hidden="true" />
      ))}
    </span>
  );
}

// Bản đồ chinh phục: quả địa cầu xoay tự do. Mỗi chủ đề TOEIC là một vùng đất, DIỆN TÍCH tỉ lệ với số từ của chủ đề,
// ngăn cách nhau bằng biển. Kéo theo hướng nào cũng xoay mãi được; chạm vào vùng để chọn (cầu xoay đưa vùng đó ra giữa).
export default function ConquestMap({ data, cards, onStudyTopic, now = Date.now(), expeditionMode = false, showExpeditionRoute = false, onRegionSelect, conqueredRegions = {}, completedLocationIndices = [] }) {
  const regions = useMemo(() => (data.isMain ? topicMastery(data.deck, cards, now) : []), [data, cards, now]);
  const ordered = useMemo(() => {
    const present = new Map(regions.map((r) => [r.code, r]));
    return [...LAYOUT.filter((c) => present.has(c)), ...regions.map((r) => r.code).filter((c) => !LAYOUT.includes(c))].map((c) => present.get(c));
  }, [regions]);
  const [picked, setPicked] = useState(null);
  const [spin, setSpin] = useState(() => !expeditionMode && !reducedMotion());
  const weightKey = ordered.map((r) => r.total).join(",");
  const [world, setWorld] = useState(() => WORLD_CACHE.get(weightKey) || null);

  const all = regions.length ? overallMastery(regions) : null;
  const weak = regions.length ? weakestRegion(regions) : null;
  const sel = regions.length
    ? ordered.find((r) => r.code === picked) || weak || ordered.find((r) => r.new + r.due > 0) || ordered[0]
    : null;
  const selIdx = sel ? ordered.indexOf(sel) : -1;
  const regionRadius = sel ? Math.sin(Math.acos(clamp(1 - 2 * sel.areaFraction, -1, 1))) : 1;
  const globeZoom = expeditionMode && picked ? clamp(0.74 / Math.max(0.12, regionRadius), 1.4, 2.05) : 1;

  // ----- trạng thái xoay; vẽ trực tiếp lên canvas, không render lại React mỗi khung hình -----
  const canvasRef = useRef(null);
  const worldRef = useRef(world);
  worldRef.current = world;
  const latest = useRef({});
  latest.current = { ordered, selIdx, globeZoom };
  const S = useRef({
    M: identity(), omega: [0, 0, 0], pend: [0, 0], dragging: false, hover: false, press: null, target: null,
    resumeAt: 0, spin, raf: 0, timer: 0, last: 0, quality: 1, ema: 0, visible: true, frames: 0,
    buffers: new Map(), off: null, pal: null, palAt: -1e9, colors: null, inited: false,
  });

  const readTheme = (cv) => {
    const s = S.current;
    const t = nowMs();
    if (s.pal && t - s.palAt < 600) return;
    s.palAt = t;
    const cs = getComputedStyle(cv);
    const get = (n) => cs.getPropertyValue(n).trim();
    s.pal = makePalette({ surface: get("--surface"), accent: get("--accent") });
    const ink = get("--ink") || "#171a2e", surface = get("--surface") || "#ffffff";
    s.colors = { ink, halo: surface, font: cs.fontFamily || "system-ui, sans-serif" };
  };

  // lowRes: đang xoay nhanh → vẽ ở độ phân giải thấp hơn rồi phóng lên (mượt hơn); đứng yên/xoay chậm → vẽ nét
  const draw = (lowFactor = 1) => {
    const cv = canvasRef.current, world = worldRef.current;
    if (!cv || !world) return;
    const ctx = cv.getContext?.("2d");
    if (!ctx) return;
    const s = S.current;
    readTheme(cv);
    const css = cv.clientWidth || 320;
    const dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 1.5);
    const renderZoom = latest.current.globeZoom || 1;
    const Nf = clamp(Math.round(css * dpr * s.quality * renderZoom), 160, 960);
    if (cv.width !== Nf) {
      cv.width = Nf;
      cv.height = Nf;
    }
    const N = lowFactor < 1 ? Math.max(140, Math.round(Nf * lowFactor)) : Nf;
    let b = s.buffers.get(N);
    if (!b) {
      const img = ctx.createImageData(N, N);
      b = { img, buf: new Uint32Array(img.data.buffer) };
      s.buffers.set(N, b);
      if (s.buffers.size > 6) s.buffers.delete(s.buffers.keys().next().value);
    }
    const { ordered, selIdx } = latest.current;
    const t0 = nowMs();
    renderGlobe({ world, M: s.M, N, buf: b.buf, pal: s.pal, regions: ordered, sel: selIdx });
    if (N === Nf) ctx.putImageData(b.img, 0, 0);
    else {
      if (!s.off) s.off = document.createElement("canvas");
      s.off.width = N;
      s.off.height = N;
      s.off.getContext("2d").putImageData(b.img, 0, 0);
      ctx.clearRect(0, 0, Nf, Nf);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(s.off, 0, 0, Nf, Nf);
    }
    // tự hạ chất lượng nếu máy yếu (vẽ một khung quá lâu), tăng lại từ từ khi máy rảnh
    const ms = nowMs() - t0;
    s.ema = s.ema ? s.ema * 0.9 + ms * 0.1 : ms;
    if (s.ema > 12 && s.quality > 0.55) {
      s.quality = Math.max(0.55, s.quality * 0.9);
      s.ema = 0;
    } else if (s.ema < 4 && s.quality < 1 && lowFactor === 1) {
      s.quality = Math.min(1, s.quality * 1.04);
    }

    // nhãn vùng: chỉ rõ khi vùng hướng về người xem, co theo phối cảnh, mờ dần về phía rìa
    const k = Nf / css, radCss = (css / 2) * DISK, c = Nf / 2, radF = c * DISK;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ordered.forEach((r, i) => {
      const reg = world.regions[i];
      if (!reg) return;
      const [x, y, z] = projectPoint(s.M, reg.centroid);
      if (z < 0.12) return;
      const theta = Math.acos(clamp(1 - 2 * reg.areaFraction, -1, 1)); // bán kính góc của vùng (tính theo diện tích)
      const size = clamp(theta * radCss * 0.5, 10, 17) * k;
      ctx.save();
      ctx.translate(c + x * radF, c - y * radF);
      ctx.scale(0.55 + 0.45 * z, 1);
      ctx.globalAlpha = clamp((z - 0.12) / 0.35, 0, 1);
      ctx.font = `700 ${size}px ${s.colors.font}`;
      ctx.lineWidth = Math.max(2, size * 0.28);
      ctx.strokeStyle = s.colors.halo;
      ctx.fillStyle = s.colors.ink;
      const name = SHORT[r.code] || r.label;
      ctx.strokeText(name, 0, -size * 0.28);
      ctx.fillText(name, 0, -size * 0.28);
      if (expeditionMode && conqueredRegions[r.code]) {
        const badgeX = ctx.measureText(name).width / 2 + size * 0.45;
        ctx.beginPath();
        ctx.arc(badgeX, -size * 0.32, Math.max(5, size * 0.3), 0, Math.PI * 2);
        ctx.fillStyle = "#20a875";
        ctx.globalAlpha = clamp((z - 0.12) / 0.35, 0, 1);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(badgeX - size * 0.12, -size * 0.32);
        ctx.lineTo(badgeX - size * 0.02, -size * 0.22);
        ctx.lineTo(badgeX + size * 0.15, -size * 0.43);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = Math.max(1.3, size * 0.1);
        ctx.stroke();
      }
      // sao vẽ bằng hình (không dùng ký tự ★ vì một số phông không có)
      const sr = size * 0.42, sy = size * 0.82, base = clamp((z - 0.12) / 0.35, 0, 1);
      for (let j = 0; j < 3; j++) {
        const on = j < r.stars;
        ctx.beginPath();
        for (let p = 0; p < 10; p++) {
          const ang = -Math.PI / 2 + (p * Math.PI) / 5, rr = p % 2 ? sr * 0.45 : sr;
          const px = (j - 1) * size * 0.95 + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.lineWidth = Math.max(2, size * 0.24);
        ctx.strokeStyle = s.colors.halo;
        ctx.globalAlpha = base;
        ctx.stroke(); // viền sáng cho dễ đọc trên nền đất
        ctx.lineWidth = Math.max(1, size * 0.08);
        ctx.strokeStyle = on ? "#c77d00" : s.colors.ink;
        ctx.globalAlpha = base * (on ? 1 : 0.55);
        if (on) {
          ctx.fillStyle = "#f5a524";
          ctx.fill();
        }
        ctx.stroke();
      }
      ctx.restore();
    });
    ctx.restore();
  };

  const radPx = () => ((canvasRef.current?.clientWidth || 320) / 2) * DISK * (latest.current.globeZoom || 1);
  const ensureLoop = () => {
    const s = S.current;
    if (s.raf || !s.visible || typeof requestAnimationFrame === "undefined") return;
    s.raf = requestAnimationFrame(tick);
  };
  function tick() {
    const s = S.current;
    s.raf = 0;
    const t = nowMs();
    const dt = clamp(s.last ? (t - s.last) / 1000 : 1 / 60, 0.001, 0.05);
    s.last = t;
    let active = false;
    if (s.dragging) {
      // áp dụng phần kéo tích lũy: xoay quanh trục vuông góc hướng kéo (theo mọi hướng, không giới hạn)
      const [dx, dy] = s.pend;
      s.pend = [0, 0];
      const len = Math.hypot(dx, dy);
      if (len > 0) {
        const th = len / radPx();
        const axis = [dy / len, dx / len, 0];
        s.M = matMul(rotAxis(axis, th), s.M);
        const inst = th / dt;
        s.omega = [s.omega[0] * 0.5 + axis[0] * inst * 0.5, s.omega[1] * 0.5 + axis[1] * inst * 0.5, 0];
      } else {
        const d = Math.exp(-dt * 14);
        s.omega = s.omega.map((v) => v * d);
      }
      active = true;
    } else if (s.target) {
      // xoay mượt tới hướng đích (đưa vùng được chọn ra giữa, cực Bắc hướng lên)
      const { axis, angle } = axisAngle(matMul(s.target, transpose(s.M)));
      if (angle < 0.003) {
        s.M = s.target;
        s.target = null;
      } else {
        s.M = matMul(rotAxis(axis, angle * Math.min(1, dt * 7)), s.M);
        active = true;
      }
    } else {
      // vận tốc góc tiến dần về vận tốc đích (tự xoay hoặc đứng yên) → tăng/giảm tốc êm, không khựng
      const auto = s.spin && !s.hover && t >= s.resumeAt;
      const want = [0, auto ? AUTO_SPEED : 0, 0];
      const k = 1 - Math.exp(-dt / EASE);
      s.omega = s.omega.map((v, i) => v + (want[i] - v) * k);
      const mag = norm3(s.omega);
      if (mag > 1e-4) {
        const m = Math.min(mag, MAX_OMEGA);
        s.M = matMul(rotAxis([s.omega[0] / mag, s.omega[1] / mag, s.omega[2] / mag], m * dt), s.M);
      }
      active = mag > 2e-3 || auto;
    }
    if (++s.frames % 40 === 0) s.M = orthonormalize(s.M); // chống trôi số học sau nhiều phép xoay
    const speed = norm3(s.omega);
    draw(s.dragging || s.target || speed > 0.6 ? 0.62 : 1);
    if (active) s.raf = requestAnimationFrame(tick);
    else s.last = 0;
  }
  const rest = () => {
    const s = S.current;
    s.resumeAt = nowMs() + IDLE_MS;
    clearTimeout(s.timer);
    if (s.spin) s.timer = setTimeout(ensureLoop, IDLE_MS + 30);
    ensureLoop();
  };

  const select = (code) => {
    setPicked(code);
    const region = ordered.find((r) => r.code === code);
    if (region) onRegionSelect?.(region);
    const i = ordered.findIndex((r) => r.code === code);
    const w = worldRef.current;
    if (i >= 0 && w?.regions[i]) {
      const s = S.current;
      s.target = levelRotation(w.regions[i].centroid);
      s.omega = [0, 0, 0];
      rest();
    }
  };

  // dựng bản đồ thế giới (một lần cho mỗi bộ số từ) sau khi trang đã hiện, để không làm đơ tab Thống kê
  useEffect(() => {
    if (!weightKey) return undefined;
    const hit = WORLD_CACHE.get(weightKey);
    if (hit) {
      setWorld(hit);
      return undefined;
    }
    const id = setTimeout(() => {
      const w = buildWorld(latest.current.ordered.map((r) => r.total));
      WORLD_CACHE.set(weightKey, w);
      setWorld(w);
    }, 40);
    return () => clearTimeout(id);
  }, [weightKey]);

  // có bản đồ: đưa vùng đang chọn ra giữa, vẽ, rồi tự xoay chậm khi rảnh
  useEffect(() => {
    const s = S.current;
    if (!world) return;
    if (!s.inited) {
      const reg = world.regions[latest.current.selIdx];
      if (reg) s.M = levelRotation(reg.centroid);
      s.inited = true;
    }
    draw();
    rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);
  useEffect(() => {
    draw(); // vẽ lại khi dữ liệu đổi (mực chinh phục, nhãn, vùng đang chọn)
  });
  useEffect(() => {
    S.current.spin = spin;
    if (spin) rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin]);
  useEffect(() => {
    const s = S.current;
    const cv = canvasRef.current;
    const ro = typeof ResizeObserver !== "undefined" && cv ? new ResizeObserver(() => draw()) : null;
    ro?.observe(cv);
    // không vẽ khi canvas khuất khỏi màn hình hoặc tab ẩn
    const io =
      typeof IntersectionObserver !== "undefined" && cv
        ? new IntersectionObserver(([e]) => {
            s.visible = e.isIntersecting;
            if (s.visible) ensureLoop();
          })
        : null;
    io?.observe(cv);
    return () => {
      ro?.disconnect();
      io?.disconnect();
      if (s.raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(s.raf);
      clearTimeout(s.timer);
      s.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- kéo để xoay (mọi hướng, cả chuột và cảm ứng) / chạm để chọn vùng -----
  const onDown = (e) => {
    if (!worldRef.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    S.current.press = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, lt: nowMs(), moved: false };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* bỏ qua */
    }
  };
  const onMove = (e) => {
    const s = S.current, p = s.press;
    if (!p) return;
    if (!p.moved) {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5) return; // chưa đủ xa: vẫn coi là chạm
      p.moved = true;
      s.dragging = true;
      s.target = null;
      ensureLoop();
    }
    s.pend = [s.pend[0] + (e.clientX - p.lx), s.pend[1] + (e.clientY - p.ly)];
    p.lx = e.clientX;
    p.ly = e.clientY;
    p.lt = nowMs();
  };
  const onUp = (e) => {
    const s = S.current, p = s.press;
    s.press = null;
    if (!p) return;
    if (p.moved) {
      s.dragging = false;
      const stale = nowMs() - p.lt > 90; // dừng tay trước khi thả: không quán tính
      if (stale) s.omega = [0, 0, 0];
      else {
        const m = norm3(s.omega);
        if (m > MAX_OMEGA) s.omega = s.omega.map((v) => (v * MAX_OMEGA) / m);
      }
      rest();
    } else if (e.type === "pointerup" && worldRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const nx = (((e.clientX - rect.left) / rect.width) * 2 - 1) / DISK;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1) / DISK;
      const i = pickRegion(worldRef.current, s.M, nx, ny);
      if (i >= 0 && latest.current.ordered[i]) select(latest.current.ordered[i].code);
    }
  };
  const onEnter = (e) => {
    if (e.pointerType === "mouse") S.current.hover = true; // đưa chuột vào thì cầu giảm tốc êm để dễ bấm
  };
  const onLeave = (e) => {
    if (e.pointerType === "mouse") {
      S.current.hover = false;
      rest();
    }
  };

  if (!regions.length) return null; // chỉ có nhãn chủ đề ở Kho chung
  const left = sel.new + sel.due;
  const SelIcon = ICON[sel.code] || BookOpen;
  const routeD = {
    general: "M15 72 C22 67 17 57 27 54 S35 68 43 61 S45 45 53 47 S58 60 66 51 S66 37 75 38 S82 47 86 34 S84 27 90 23",
    office: "M14 65 C20 55 26 70 33 59 S37 45 46 49 S53 60 59 50 S62 38 70 42 S77 48 82 36 S85 27 91 24",
    finance: "M13 70 C20 65 22 48 30 51 S39 65 45 57 S49 42 57 45 S62 59 69 49 S72 34 79 36 S84 42 90 23",
    marketing: "M14 68 C19 57 27 60 32 51 S35 42 43 48 S51 68 58 55 S61 39 70 42 S78 50 82 38 S86 28 91 23",
    operations: "M13 72 C18 62 25 65 31 55 S37 41 44 45 S49 63 57 57 S62 42 70 44 S76 54 82 39 S86 29 91 23",
    hr: "M14 67 C21 59 25 45 34 48 S40 65 48 58 S52 41 61 46 S67 61 74 49 S79 35 84 36 S87 27 91 23",
    travel: "M13 72 C20 69 22 54 29 55 S38 63 44 54 S48 40 57 43 S64 57 71 50 S77 35 83 38 S87 28 91 23",
    service: "M14 69 C20 60 24 51 32 54 S39 67 46 57 S51 42 59 47 S66 61 73 51 S78 37 84 39 S88 28 91 23",
    legal: "M14 70 C21 64 24 50 31 50 S39 62 47 56 S52 43 59 44 S66 59 72 49 S79 34 84 37 S88 27 91 23",
    tech: "M13 72 C20 66 20 50 29 52 S37 66 44 58 S47 42 56 44 S63 58 70 51 S75 36 82 38 S87 29 91 23",
    facilities: "M14 68 C20 60 24 47 32 50 S39 63 46 58 S51 43 59 47 S66 60 73 50 S79 38 85 38 S88 28 91 23",
    events: "M13 71 C20 61 25 65 32 55 S36 40 44 44 S51 63 58 55 S62 40 70 43 S76 56 83 43 S87 30 91 23",
  }[picked] || "M15 72 C22 67 17 57 27 54 S35 68 43 61 S45 45 53 47 S58 60 66 51 S66 37 75 38 S82 47 86 34 S84 27 90 23";

  return (
    <div className={`panel wide conquest${expeditionMode ? " expedition-globe" : ""}${expeditionMode && picked ? " is-zoomed" : ""}`} style={expeditionMode ? { "--globe-zoom": globeZoom } : undefined}>
      <h3>
        <Compass size={16} /> Bản đồ chinh phục
      </h3>
      {!expeditionMode && <p className="plan-line">
        Đã chinh phục {all.conquered}/{regions.length} vùng · {pct(all.pct)}% từ TOEIC ưu tiên đã nhớ vững
      </p>}

      <div className="globe-wrap">
        <div className="globe-col">
          <div className="globe-stage">
            <canvas
              ref={canvasRef}
              className="globe-canvas"
              role="img"
              aria-label="Quả địa cầu: mỗi chủ đề TOEIC là một vùng đất, vùng càng to thì chủ đề càng nhiều từ. Dùng danh sách chủ đề bên dưới để chọn vùng."
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerEnter={onEnter}
              onPointerLeave={onLeave}
            />
            {!world && <div className="globe-loading">Đang dựng bản đồ…</div>}
            {expeditionMode && picked && showExpeditionRoute && <svg className="expedition-globe-trail" viewBox="0 0 100 100" aria-hidden="true">
              <path className="globe-trail-shadow" d={routeD} />
              <path className="globe-trail-line" d={routeD} />
              {[{ x: 17, y: 68 }, { x: 38, y: 60 }, { x: 60, y: 52 }, { x: 81, y: 38 }, { x: 88, y: 25 }].map((point, i) => <circle key={i} className={`globe-trail-stop${completedLocationIndices.includes(i) ? " done" : ""}`} cx={point.x} cy={point.y} r="1.9" />)}
            </svg>}
          </div>
          <div className="globe-tools">
            <span className="muted">{expeditionMode ? "Chạm một vùng đất để bắt đầu hành trình" : "Kéo để xoay mọi hướng · chạm vào vùng đất để chọn"}</span>
            {!expeditionMode && <button className="spin-btn" aria-pressed={spin} onClick={() => setSpin((v) => !v)}>
              {spin ? <Pause size={14} /> : <Play size={14} />} {spin ? "Dừng xoay" : "Tự xoay"}
            </button>}
          </div>
        </div>

        {!expeditionMode && <div className="globe-detail" aria-live="polite">
          <h4>
            <SelIcon size={18} aria-hidden="true" /> {sel.label}
          </h4>
          <Stars n={sel.stars} />
          <p className="muted">
            {sel.mastered + sel.solid}/{sel.total} từ nhớ vững · {stateText(sel)}
          </p>
          <div className="chips">
            <span>Chưa học {sel.new}</span>
            <span>Đang học {sel.learning}</span>
            <span>Vững {sel.solid}</span>
            <span>Thuộc {sel.mastered}</span>
          </div>
          {sel === weak && <p className="muted">Đây là vùng cần củng cố nhất (nhớ trung bình {pct(sel.avgR)}%).</p>}
          <button className="primary" disabled={left === 0} onClick={() => onStudyTopic(sel.code)}>
            {left === 0
              ? "Đã ôn xong vùng này"
              : sel.due > 0
              ? `Học vùng này: ôn ${sel.due} thẻ${sel.new ? ` + ${Math.min(sel.new, 10)} từ mới` : ""}`
              : `Học vùng này: ${Math.min(sel.new, 10)} từ mới`}
          </button>
        </div>}
      </div>

      {/* Danh sách chủ đề: chọn nhanh vùng ở mặt sau quả cầu, và dành cho bàn phím / trình đọc màn hình */}
      <div className={`region-chips${expeditionMode ? " expedition-region-list" : ""}`} role="group" aria-label="Chọn vùng chủ đề">
        {ordered.map((r) => (
          <button
            key={r.code}
            className={`region-chip s${r.stars}${r.code === sel.code ? " on" : ""}`}
            aria-pressed={r.code === sel.code}
            aria-label={`${r.label}, ${r.total} từ, ${r.stars} trên 3 sao, ${r.mastered + r.solid} từ nhớ vững`}
            onClick={() => select(r.code)}
          >
            {SHORT[r.code] || r.label}
            {expeditionMode ? (conqueredRegions[r.code] ? <span className="region-conquered"><Check size={12} /> Đã chinh phục</span> : <span>{r.total} từ</span>) : <span aria-hidden="true">{"★".repeat(r.stars) || "·"}</span>}
          </button>
        ))}
      </div>

      {!expeditionMode && <p className="muted">
        Vùng đất càng to thì chủ đề càng nhiều từ; giữa các vùng là biển. Phần đất đã chinh phục lan từ trung tâm
        ra bờ theo mức nhớ vững (nhớ được từ 1 tuần trở lên), không theo số lần lật thẻ; từ quên sẽ làm phần đó thu
        lại. 3 sao là đã chinh phục.
      </p>}
    </div>
  );
}
