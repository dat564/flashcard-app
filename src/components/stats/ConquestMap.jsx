import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Users,
  Coins,
  Megaphone,
  Factory,
  Plane,
  ConciergeBell,
  Scale,
  Cpu,
  HardHat,
  Mic,
  BookOpen,
  Star,
  Compass,
  Pause,
  Play,
  Check,
} from "lucide-react";
import {
  overallMastery,
  topicMastery,
  weakestRegion,
  starsOf,
} from "../../lib/mastery";
import {
  axisAngle,
  identity,
  levelRotation,
  matMul,
  orthonormalize,
  rotAxis,
  transpose,
} from "../../lib/globe";
import {
  DISK,
  makePalette,
  pickRegion,
  projectPoint,
  renderGlobe,
} from "../../lib/globeRender";
import { createGlobeGL } from "../../lib/globeGL";
import { buildWorld } from "../../lib/worldmap";
import { buildRegionRoute } from "../../lib/regionRoute";

const ICON = {
  office: Building2,
  hr: Users,
  finance: Coins,
  marketing: Megaphone,
  operations: Factory,
  travel: Plane,
  service: ConciergeBell,
  legal: Scale,
  tech: Cpu,
  facilities: HardHat,
  events: Mic,
  general: BookOpen,
};
// Tên ngắn để vừa trong vùng đất trên quả cầu
const SHORT = {
  office: "Văn phòng",
  hr: "Nhân sự",
  finance: "Tài chính",
  marketing: "Marketing",
  operations: "Sản xuất",
  travel: "Du lịch",
  service: "Dịch vụ",
  legal: "Pháp lý",
  tech: "Công nghệ",
  facilities: "Cơ sở VC",
  events: "Sự kiện",
  general: "Từ chung",
};
const LAYOUT = [
  "general",
  "office",
  "finance",
  "marketing",
  "operations",
  "hr",
  "travel",
  "service",
  "legal",
  "tech",
  "facilities",
  "events",
];
const AUTO_SPEED = 0.17;
const IDLE_MS = 3500;
const EASE = 0.8;
const MAX_OMEGA = 9;
const IDLE_FRAME_MS = 31; // đứng yên: ~30 khung/giây là đủ cho sóng và mây
const WORLD_CACHE = new Map();

const pct = (x) => Math.round(x * 100);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const nowMs = () =>
  typeof performance !== "undefined" ? performance.now() : Date.now();
const reducedMotion = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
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
        <Star
          key={i}
          size={size}
          className={i < n ? "on" : ""}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

// Bản đồ chinh phục: quả địa cầu xoay tự do. Mỗi chủ đề TOEIC là một vùng đất, DIỆN TÍCH tỉ lệ với số từ của chủ đề.
export default function ConquestMap({
  data,
  cards,
  onStudyTopic,
  now, // mặc định: thời điểm tính (không đặt Date.now() ở đây vì sẽ làm useMemo tính lại mỗi lần vẽ)
  expeditionMode = false,
  showExpeditionRoute = false,
  onRegionSelect,
  conqueredRegions = {},
  regionProgress = {},
  route = null,
  onStopClick,
  stageOverlay = null,
  paused = false, // đang bị phiên học / trận đấu che kín: ngừng vẽ để dành máy
}) {
  const regions = useMemo(
    () => (data.isMain ? topicMastery(data.deck, cards, now) : []),
    [data.isMain, data.deck, cards, now]
  );
  const ordered = useMemo(() => {
    const present = new Map(regions.map((r) => [r.code, r]));
    return [
      ...LAYOUT.filter((c) => present.has(c)),
      ...regions.map((r) => r.code).filter((c) => !LAYOUT.includes(c)),
    ].map((c) => present.get(c));
  }, [regions]);

  // Chế độ thám hiểm: đất sáng dần theo số chặng đã qua; qua đủ chặng = chinh phục (3 sao, tô đầy)
  const viewOrdered = useMemo(() => {
    if (!expeditionMode) return ordered;
    return ordered.map((r) => {
      const conquered = !!conqueredRegions[r.code];
      const prog = conquered ? 1 : Math.min(1, regionProgress[r.code] || 0);
      const p = Math.max(r.pct, prog);
      return {
        ...r,
        pct: p,
        learned: Math.max(r.learned, prog > 0 ? 1 : 0),
        stars: conquered ? 3 : Math.min(2, Math.max(r.stars, starsOf(p))),
      };
    });
  }, [ordered, expeditionMode, conqueredRegions, regionProgress]);

  const [picked, setPicked] = useState(null);
  const [spin, setSpin] = useState(() => !expeditionMode && !reducedMotion());
  const weightKey = ordered.map((r) => r.total).join(",");
  const [world, setWorld] = useState(() => WORLD_CACHE.get(weightKey) || null);

  const all = regions.length ? overallMastery(regions) : null;
  const weak = regions.length ? weakestRegion(regions) : null;
  const sel = regions.length
    ? ordered.find((r) => r.code === picked) ||
      weak ||
      ordered.find((r) => r.new + r.due > 0) ||
      ordered[0]
    : null;
  const selIdx = sel ? ordered.indexOf(sel) : -1;

  // Kích thước thật của vùng đang chọn (góc xa nhất từ tâm) → tính mức zoom vừa khung
  const regionExtent = useMemo(() => {
    if (!expeditionMode || !picked || !world || selIdx < 0) return null;
    const reg = world.regions[selIdx];
    if (!reg) return null;
    const { W, H, lab, ratio } = world;
    const cc = reg.centroid;
    const theta = Math.acos(clamp(1 - 2 * reg.areaFraction, -1, 1));
    const cosMin = Math.cos(Math.min(Math.PI, theta * 1.6 + 0.05));
    const sinLon = new Float64Array(W),
      cosLon = new Float64Array(W);
    for (let u = 0; u < W; u++) {
      const lon = ((u + 0.5) / W) * 2 * Math.PI - Math.PI;
      sinLon[u] = Math.sin(lon);
      cosLon[u] = Math.cos(lon);
    }
    let minDot = 1;
    for (let v = 0; v < H; v++) {
      const lat = Math.PI / 2 - ((v + 0.5) / H) * Math.PI;
      const cl = Math.cos(lat),
        sl = Math.sin(lat);
      for (let u = 0; u < W; u++) {
        const t = v * W + u;
        if (lab[t] - 1 !== selIdx || ratio[t] >= 100) continue;
        const d = cl * sinLon[u] * cc[0] + sl * cc[1] + cl * cosLon[u] * cc[2];
        if (d >= cosMin && d < minDot) minDot = d;
      }
    }
    return Math.acos(clamp(minDot, -1, 1));
  }, [expeditionMode, picked, world, selIdx]);

  const globeZoom =
    expeditionMode && picked && regionExtent != null
      ? clamp(
          0.64 / (Math.max(0.05, Math.sin(Math.min(regionExtent, 1.2))) * DISK),
          1.3,
          5
        )
      : 1;
  const stopCount = route?.kinds?.length || 5;
  const routeData = useMemo(
    () =>
      expeditionMode && picked && showExpeditionRoute && world && selIdx >= 0
        ? buildRegionRoute(world, selIdx, stopCount)
        : null,
    [expeditionMode, picked, showExpeditionRoute, world, selIdx, stopCount]
  );

  // Bấm "Toàn cảnh" ở trang cha → thu nhỏ về toàn cầu
  useEffect(() => {
    if (expeditionMode && !showExpeditionRoute) setPicked(null);
  }, [expeditionMode, showExpeditionRoute]);

  const canvasRef = useRef(null);
  const worldRef = useRef(world);
  worldRef.current = world;
  const latest = useRef({});
  latest.current = {
    ordered,
    viewOrdered,
    selIdx,
    globeZoom,
    routeData,
    route,
    onStopClick,
    conqueredRegions,
    expeditionMode,
    paused,
  };
  const S = useRef({
    M: identity(),
    omega: [0, 0, 0],
    pend: [0, 0],
    dragging: false,
    hover: false,
    press: null,
    target: null,
    resumeAt: 0,
    spin,
    raf: 0,
    timer: 0,
    last: 0,
    quality: 1,
    ema: 0,
    visible: true,
    frames: 0,
    buffers: new Map(),
    base: null,
    baseKey: "",
    zoom: 1,
    hits: [],
    pal: null,
    palAt: -1e9,
    colors: null,
    inited: false,
    gl: undefined, // undefined: chưa thử; null: không dùng được GPU
    glScale: 1,
    frameEma: 0,
    lastDraw: 0,
    wasActive: false,
  });

  const readTheme = (cv) => {
    const s = S.current;
    const t = nowMs();
    if (s.pal && t - s.palAt < 600) return;
    s.palAt = t;
    const cs = getComputedStyle(cv);
    const get = (n) => cs.getPropertyValue(n).trim();
    s.pal = makePalette({ surface: get("--surface"), accent: get("--accent") });
    const ink = get("--ink") || "#171a2e",
      surface = get("--surface") || "#ffffff";
    s.colors = {
      ink,
      halo: surface,
      font: cs.fontFamily || "system-ui, sans-serif",
    };
  };

  // Dự phòng khi không có WebGL2: vẽ bằng CPU (chỉ thêm chi tiết khi đứng yên cho đỡ nặng)
  const drawCpu = (ctx, world, Nf, mode) => {
    const s = S.current;
    const still = mode === "rest";
    const scale = still
      ? 1
      : mode === "fast"
      ? Math.max(0.4, 0.62 * s.quality)
      : s.quality;
    const N = still ? Nf : Math.max(160, Math.round(Nf * scale));
    const Z = s.zoom;
    const { viewOrdered, selIdx } = latest.current;

    // Vẽ lớp nền (đắt) chỉ khi có thay đổi; lớp phủ (nhãn, đường đi) vẽ lại nhẹ nhàng mỗi lần
    const themeAttr =
      typeof document !== "undefined"
        ? document.documentElement.getAttribute("data-theme") || ""
        : "";
    const key = [
      N,
      Z.toFixed(3),
      selIdx,
      still ? 1 : 0,
      themeAttr,
      s.M.map((v) => v.toFixed(5)).join(","),
      viewOrdered
        .map((r) => `${r.stars}:${Math.round(r.pct * 100)}:${r.learned}`)
        .join(","),
    ].join("|");
    const t0 = nowMs();
    let rendered = false;
    if (s.baseKey !== key || !s.base) {
      let b = s.buffers.get(N);
      if (!b) {
        const img = ctx.createImageData(N, N);
        b = { img, buf: new Uint32Array(img.data.buffer) };
        s.buffers.set(N, b);
        if (s.buffers.size > 6) s.buffers.delete(s.buffers.keys().next().value);
      }
      renderGlobe({
        world,
        M: s.M,
        N,
        buf: b.buf,
        pal: s.pal,
        regions: viewOrdered,
        sel: selIdx,
        zoom: Z,
        detail: still,
      });
      if (!s.base) s.base = document.createElement("canvas");
      s.base.width = N;
      s.base.height = N;
      s.base.getContext("2d").putImageData(b.img, 0, 0);
      s.baseKey = key;
      rendered = true;
    }
    ctx.clearRect(0, 0, Nf, Nf);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(s.base, 0, 0, Nf, Nf);

    // tự hạ chất lượng khi xoay nếu máy yếu (chỉ ảnh hưởng lúc đang chuyển động)
    if (rendered && !still) {
      const ms = nowMs() - t0;
      s.ema = s.ema ? s.ema * 0.9 + ms * 0.1 : ms;
      if (s.ema > 16 && s.quality > 0.5) {
        s.quality = Math.max(0.5, s.quality * 0.9);
        s.ema = 0;
      } else if (s.ema < 7 && s.quality < 1) {
        s.quality = Math.min(1, s.quality * 1.05);
      }
    }
  };

  // mode: "rest" = đứng yên → vẽ full nét + chi tiết địa hình; "move"/"fast" = đang xoay/zoom → vẽ nhẹ để mượt
  const draw = (mode = "rest") => {
    const cv = canvasRef.current,
      world = worldRef.current;
    if (!cv || !world) return;
    const ctx = cv.getContext?.("2d");
    if (!ctx) return;
    const s = S.current;
    readTheme(cv);
    const css = cv.clientWidth || 320;
    const dpr = Math.min(
      (typeof window !== "undefined" && window.devicePixelRatio) || 1,
      2
    );
    const Nf = clamp(Math.round(css * dpr), 200, 1400);
    if (cv.width !== Nf) {
      cv.width = Nf;
      cv.height = Nf;
    }
    const Z = s.zoom;
    const {
      viewOrdered,
      selIdx,
      routeData: rd,
      route: rt,
      conqueredRegions: conq,
      expeditionMode: exp,
    } = latest.current;
    s.lastDraw = nowMs();

    // Ưu tiên GPU: luôn đủ nét + chi tiết địa hình, kể cả khi đang zoom/xoay
    if (s.gl === undefined) s.gl = createGlobeGL();
    let onGpu = false;
    if (s.gl) {
      onGpu = s.gl.render({
        world,
        M: s.M,
        N: Math.round(Nf * s.glScale),
        pal: s.pal,
        regions: viewOrdered,
        sel: selIdx,
        zoom: Z,
        time: reducedMotion() ? 0 : nowMs() / 1000,
      });
      if (onGpu) {
        ctx.clearRect(0, 0, Nf, Nf);
        ctx.drawImage(s.gl.canvas, 0, 0, Nf, Nf);
      } else s.gl = null;
    }
    if (!onGpu) drawCpu(ctx, world, Nf, mode);

    // nhãn vùng
    const k = Nf / css,
      radCss = (css / 2) * DISK * Z,
      c = Nf / 2,
      radF = c * DISK * Z;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    viewOrdered.forEach((r, i) => {
      const reg = world.regions[i];
      if (!reg) return;
      if (rd && i === selIdx) return; // đang hiện đường đi: ẩn tên vùng cho khỏi chồng chữ
      const [x, y, z] = projectPoint(s.M, reg.centroid);
      if (z < 0.12) return;
      const theta = Math.acos(clamp(1 - 2 * reg.areaFraction, -1, 1));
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
      if (exp && conq[r.code]) {
        const badgeX = ctx.measureText(name).width / 2 + size * 0.45;
        ctx.beginPath();
        ctx.arc(badgeX, -size * 0.32, Math.max(5, size * 0.3), 0, Math.PI * 2);
        ctx.fillStyle = "#20a875";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(badgeX - size * 0.12, -size * 0.32);
        ctx.lineTo(badgeX - size * 0.02, -size * 0.22);
        ctx.lineTo(badgeX + size * 0.15, -size * 0.43);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = Math.max(1.3, size * 0.1);
        ctx.stroke();
      }
      const sr = size * 0.42,
        sy = size * 0.82,
        base = clamp((z - 0.12) / 0.35, 0, 1);
      for (let j = 0; j < 3; j++) {
        const on = j < r.stars;
        ctx.beginPath();
        for (let p = 0; p < 10; p++) {
          const ang = -Math.PI / 2 + (p * Math.PI) / 5,
            rr = p % 2 ? sr * 0.45 : sr;
          const px = (j - 1) * size * 0.95 + Math.cos(ang) * rr,
            py = sy + Math.sin(ang) * rr;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.lineWidth = Math.max(2, size * 0.24);
        ctx.strokeStyle = s.colors.halo;
        ctx.globalAlpha = base;
        ctx.stroke();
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

    // ----- đường lộ trình bám địa hình + các chặng (kích thước chữ/chấm cố định theo màn hình) -----
    s.hits = [];
    if (rd) {
      const kk = k;
      ctx.save();
      const P = rd.pts.map((p) => projectPoint(s.M, p));
      const XY = (q) => [c + q[0] * radF, c - q[1] * radF];
      const lw = 3.6 * kk;
      const strokePath = (a, b, color, w) => {
        ctx.beginPath();
        let pen = false;
        for (let i = a; i <= b; i++) {
          const q = P[i];
          if (q[2] < 0.03) {
            pen = false;
            continue;
          }
          const [x, y] = XY(q);
          if (!pen) {
            ctx.moveTo(x, y);
            pen = true;
          } else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
      };
      const stops = rd.stops;
      const cur = rt?.current ?? 0;
      const allDone = cur >= stops.length;
      const personAt = Math.min(cur, stops.length - 1);
      const last = P.length - 1;
      strokePath(0, last, "rgba(20,22,42,.92)", lw * 1.9);
      // đất đã chinh phục màu vàng → đường đi chuyển sang trắng cho nổi
      strokePath(0, last, viewOrdered[selIdx]?.stars === 3 ? "#ffffff" : "#ffe56d", lw);
      if (cur > 0) strokePath(0, stops[personAt], "#37d6a0", lw);

      stops.forEach((pi, j) => {
        const q = P[pi];
        if (q[2] < 0.08) return;
        const [x, y] = XY(q);
        const person = j === personAt;
        const done = (rt?.completed || []).includes(j);
        const kind = rt?.kinds?.[j] || "stop";
        const boss = kind !== "stop";
        const crowded = stops.length > 7;
        const R =
          (kind === "boss" ? 16 : boss ? 13 : person ? (crowded ? 12 : 14) : crowded ? 8 : 11) * kk;
        ctx.globalAlpha = clamp((q[2] - 0.08) / 0.25, 0, 1);
        if (rt?.selected === j) {
          ctx.beginPath();
          ctx.arc(x, y, R + 4 * kk, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2 * kk;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = done
          ? "#20a875"
          : boss
          ? "#d6334c"
          : person
          ? allDone
            ? "#20a875"
            : "#f08a3c"
          : "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2.5 * kk;
        ctx.strokeStyle = person || done || boss ? "#ffffff" : "#7156ff";
        ctx.stroke();
        if (boss && !done) {
          // trùm cuối đội vương miện, trùm canh cửa là hai thanh kiếm bắt chéo
          ctx.fillStyle = ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          if (kind === "boss") {
            [[-0.55, 0.38], [-0.62, -0.35], [-0.26, -0.02], [0, -0.52], [0.26, -0.02], [0.62, -0.35], [0.55, 0.38]]
              .forEach(([a, b], i) => ctx[i ? "lineTo" : "moveTo"](x + a * R, y + b * R));
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.lineWidth = R * 0.2;
            for (const d of [1, -1]) {
              ctx.moveTo(x - d * R * 0.42, y - R * 0.42);
              ctx.lineTo(x + d * R * 0.42, y + R * 0.42);
              ctx.moveTo(x + d * R * 0.12, y + R * 0.42);
              ctx.lineTo(x + d * R * 0.42, y + R * 0.12);
            }
            ctx.stroke();
          }
        } else if (person && !done) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(x, y - R * 0.3, R * 0.26, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x, y + R * 0.62, R * 0.52, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
        } else if (done) {
          ctx.beginPath();
          ctx.moveTo(x - R * 0.38, y + R * 0.02);
          ctx.lineTo(x - R * 0.1, y + R * 0.3);
          ctx.lineTo(x + R * 0.42, y - R * 0.3);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = R * 0.28;
          ctx.stroke();
        }
        // tên chặng: so le trên/dưới để không chồng nhau
        // nhiều chặng thì chỉ ghi tên chặng đang đứng, đang chọn và trùm cuối
        const named = !crowded || person || rt?.selected === j || kind === "boss";
        const name = named ? rt?.names?.[j] : null;
        if (name && q[2] > 0.25) {
          ctx.globalAlpha = clamp((q[2] - 0.25) / 0.25, 0, 1);
          ctx.font = `700 ${12.5 * kk}px ${s.colors.font}`;
          ctx.textAlign = "center";
          const above = j % 2 === 0;
          ctx.textBaseline = above ? "alphabetic" : "hanging";
          ctx.lineJoin = "round";
          ctx.lineWidth = 3.4 * kk;
          ctx.strokeStyle = "rgba(15,17,32,.92)";
          ctx.fillStyle = "#ffffff";
          const ty = above ? y - R - 7 * kk : y + R + 7 * kk;
          ctx.strokeText(name, x, ty);
          ctx.fillText(name, x, ty);
        }
        s.hits.push({ j, nx: q[0], ny: q[1], rn: R / radF });
      });
      ctx.restore();
    }
  };

  const radPx = () =>
    ((canvasRef.current?.clientWidth || 320) / 2) * DISK * S.current.zoom;
  const ensureLoop = () => {
    const s = S.current;
    if (
      s.raf ||
      !s.visible ||
      latest.current.paused ||
      typeof requestAnimationFrame === "undefined"
    )
      return;
    s.raf = requestAnimationFrame(tick);
  };
  function tick() {
    const s = S.current;
    s.raf = 0;
    const t = nowMs();
    const dt = clamp(s.last ? (t - s.last) / 1000 : 1 / 60, 0.001, 0.05);
    s.last = t;
    let active = false;
    // zoom mượt tới mức đích
    const zt = latest.current.globeZoom || 1;
    let zooming = false;
    if (Math.abs(zt - s.zoom) > 0.004) {
      s.zoom += (zt - s.zoom) * (1 - Math.exp(-dt * 6));
      zooming = true;
      active = true;
    } else s.zoom = zt;

    if (s.dragging) {
      const [dx, dy] = s.pend;
      s.pend = [0, 0];
      const len = Math.hypot(dx, dy);
      if (len > 0) {
        const th = len / radPx();
        const axis = [dy / len, dx / len, 0];
        s.M = matMul(rotAxis(axis, th), s.M);
        const inst = th / dt;
        s.omega = [
          s.omega[0] * 0.5 + axis[0] * inst * 0.5,
          s.omega[1] * 0.5 + axis[1] * inst * 0.5,
          0,
        ];
      } else {
        const d = Math.exp(-dt * 14);
        s.omega = s.omega.map((v) => v * d);
      }
      active = true;
    } else if (s.target) {
      const { axis, angle } = axisAngle(matMul(s.target, transpose(s.M)));
      if (angle < 0.003) {
        s.M = s.target;
        s.target = null;
      } else {
        s.M = matMul(rotAxis(axis, angle * Math.min(1, dt * 7)), s.M);
        active = true;
      }
    } else {
      const auto = s.spin && !s.hover && t >= s.resumeAt;
      const want = [0, auto ? AUTO_SPEED : 0, 0];
      const k = 1 - Math.exp(-dt / EASE);
      s.omega = s.omega.map((v, i) => v + (want[i] - v) * k);
      const mag = norm3(s.omega);
      if (mag > 1e-4) {
        const m = Math.min(mag, MAX_OMEGA);
        s.M = matMul(
          rotAxis(
            [s.omega[0] / mag, s.omega[1] / mag, s.omega[2] / mag],
            m * dt
          ),
          s.M
        );
      }
      if (mag > 2e-3 || auto) active = true;
    }
    if (++s.frames % 40 === 0) s.M = orthonormalize(s.M);
    const speed = norm3(s.omega);
    // đứng yên → vẽ full nét; đang chuyển động → vẽ nhẹ
    const animate = !!s.gl && !reducedMotion(); // sóng + mây cần vẽ liên tục
    if (active) {
      draw(s.dragging || s.target || zooming || speed > 0.6 ? "fast" : "move");
      // máy yếu (khung hình kéo dài liên tục) → giảm độ phân giải GPU một nấc
      if (s.gl && s.wasActive) {
        s.frameEma = s.frameEma ? s.frameEma * 0.95 + dt * 0.05 : dt;
        if (s.frameEma > 0.028 && s.glScale > 0.55) {
          s.glScale *= 0.85;
          s.frameEma = 0;
        }
      }
    } else if (!animate || s.wasActive || t - s.lastDraw >= IDLE_FRAME_MS)
      draw("rest");
    s.wasActive = active;
    if (s.visible && !latest.current.paused && (active || animate)) s.raf = requestAnimationFrame(tick);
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

  // dựng bản đồ thế giới (một lần cho mỗi bộ số từ) sau khi trang đã hiện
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
    draw(); // lớp nền được cache nên vẽ lại sau mỗi lần render rất nhẹ
  });
  // đổi mức zoom đích → chạy vòng lặp để zoom mượt
  useEffect(() => {
    ensureLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globeZoom]);
  useEffect(() => {
    if (!paused) ensureLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);
  useEffect(() => {
    S.current.spin = spin;
    if (spin) rest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin]);
  useEffect(() => {
    const s = S.current;
    const cv = canvasRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && cv
        ? new ResizeObserver(() => draw())
        : null;
    ro?.observe(cv);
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
      if (s.raf && typeof cancelAnimationFrame !== "undefined")
        cancelAnimationFrame(s.raf);
      clearTimeout(s.timer);
      s.raf = 0;
      s.gl?.dispose();
      s.gl = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- kéo để xoay / chạm để chọn vùng hoặc chặng -----
  const onDown = (e) => {
    if (!worldRef.current || (e.pointerType === "mouse" && e.button !== 0))
      return;
    S.current.press = {
      sx: e.clientX,
      sy: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      lt: nowMs(),
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* bỏ qua */
    }
  };
  const onMove = (e) => {
    const s = S.current,
      p = s.press;
    if (!p) return;
    if (!p.moved) {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5) return;
      p.moved = true;
      latest.current.onStopClick?.(null);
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
    const s = S.current,
      p = s.press;
    s.press = null;
    if (!p) return;
    if (p.moved) {
      s.dragging = false;
      const stale = nowMs() - p.lt > 90;
      if (stale) s.omega = [0, 0, 0];
      else {
        const m = norm3(s.omega);
        if (m > MAX_OMEGA) s.omega = s.omega.map((v) => (v * MAX_OMEGA) / m);
      }
      rest();
    } else if (e.type === "pointerup" && worldRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const z = s.zoom;
      const nx = (((e.clientX - rect.left) / rect.width) * 2 - 1) / (DISK * z);
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1) / (DISK * z);
      const hit = (s.hits || []).find(
        (h) => Math.hypot(h.nx - nx, h.ny - ny) < Math.max(0.07 / z, h.rn * 2)
      );
      if (hit) {
        latest.current.onStopClick?.(hit.j, {
          x: 0.5 + ((hit.nx * DISK) / 2) * z,
          y: 0.5 - ((hit.ny * DISK) / 2) * z,
        });
        return;
      }
      latest.current.onStopClick?.(null);
      const i = pickRegion(worldRef.current, s.M, nx, ny);
      if (i >= 0 && latest.current.ordered[i])
        select(latest.current.ordered[i].code);
    }
  };
  const onEnter = (e) => {
    if (e.pointerType === "mouse") S.current.hover = true;
  };
  const onLeave = (e) => {
    if (e.pointerType === "mouse") {
      S.current.hover = false;
      rest();
    }
  };

  if (!regions.length) return null;
  const left = sel.new + sel.due;
  const SelIcon = ICON[sel.code] || BookOpen;

  return (
    <div
      className={`panel wide conquest${
        expeditionMode ? " expedition-globe" : ""
      }${expeditionMode && picked ? " is-zoomed" : ""}`}
    >
      <h3>
        <Compass size={16} /> Bản đồ chinh phục
      </h3>
      {!expeditionMode && (
        <p className="plan-line">
          Đã chinh phục {all.conquered}/{regions.length} vùng · {pct(all.pct)}%
          từ TOEIC ưu tiên đã nhớ vững
        </p>
      )}

      <div className="globe-wrap">
        <div className="globe-col">
          <div className="globe-stage-wrap">
            <div className="globe-stage">
              <canvas
                ref={canvasRef}
                className="globe-canvas"
                role="img"
                aria-label="Quả địa cầu: mỗi chủ đề TOEIC là một vùng đất, vùng càng to thì chủ đề càng nhiều từ. Dùng danh sách chủ đề bên dưới để chọn vùng."
                // zoom đã nằm trong bộ vẽ (nét), nên tắt phóng to bằng CSS
                style={
                  expeditionMode
                    ? { transform: "none", filter: "none", transition: "none" }
                    : undefined
                }
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onPointerEnter={onEnter}
                onPointerLeave={onLeave}
              />
              {!world && <div className="globe-loading">Đang dựng bản đồ…</div>}
            </div>
            {stageOverlay}
          </div>
          <div className="globe-tools">
            <span className="muted">
              {expeditionMode
                ? picked
                  ? "Kéo để xoay · chạm chấm tròn để mở chặng"
                  : "Chạm một vùng đất để bắt đầu hành trình"
                : "Kéo để xoay mọi hướng · chạm vào vùng đất để chọn"}
            </span>
            {!expeditionMode && (
              <button
                className="spin-btn"
                aria-pressed={spin}
                onClick={() => setSpin((v) => !v)}
              >
                {spin ? <Pause size={14} /> : <Play size={14} />}{" "}
                {spin ? "Dừng xoay" : "Tự xoay"}
              </button>
            )}
          </div>
        </div>

        {!expeditionMode && (
          <div className="globe-detail" aria-live="polite">
            <h4>
              <SelIcon size={18} aria-hidden="true" /> {sel.label}
            </h4>
            <Stars n={sel.stars} />
            <p className="muted">
              {sel.mastered + sel.solid}/{sel.total} từ nhớ vững ·{" "}
              {stateText(sel)}
            </p>
            <div className="chips">
              <span>Chưa học {sel.new}</span>
              <span>Đang học {sel.learning}</span>
              <span>Vững {sel.solid}</span>
              <span>Thuộc {sel.mastered}</span>
            </div>
            {sel === weak && (
              <p className="muted">
                Đây là vùng cần củng cố nhất (nhớ trung bình {pct(sel.avgR)}%).
              </p>
            )}
            <button
              className="primary"
              disabled={left === 0}
              onClick={() => onStudyTopic(sel.code)}
            >
              {left === 0
                ? "Đã ôn xong vùng này"
                : sel.due > 0
                ? `Học vùng này: ôn ${sel.due} thẻ${
                    sel.new ? ` + ${Math.min(sel.new, 10)} từ mới` : ""
                  }`
                : `Học vùng này: ${Math.min(sel.new, 10)} từ mới`}
            </button>
          </div>
        )}
      </div>

      <div
        className={`region-chips${
          expeditionMode ? " expedition-region-list" : ""
        }`}
        role="group"
        aria-label="Chọn vùng chủ đề"
      >
        {viewOrdered.map((r) => (
          <button
            key={r.code}
            className={`region-chip s${r.stars}${
              r.code === sel.code ? " on" : ""
            }`}
            aria-pressed={r.code === sel.code}
            aria-label={`${r.label}, ${r.total} từ, ${r.stars} trên 3 sao, ${
              r.mastered + r.solid
            } từ nhớ vững`}
            onClick={() => select(r.code)}
          >
            {SHORT[r.code] || r.label}
            {expeditionMode ? (
              conqueredRegions[r.code] ? (
                <span className="region-conquered">
                  <Check size={12} /> Đã chinh phục
                </span>
              ) : (
                <span>{r.total} từ</span>
              )
            ) : (
              <span aria-hidden="true">{"★".repeat(r.stars) || "·"}</span>
            )}
          </button>
        ))}
      </div>

      {!expeditionMode && (
        <p className="muted">
          Vùng đất càng to thì chủ đề càng nhiều từ; giữa các vùng là biển. Phần
          đất đã chinh phục lan từ trung tâm ra bờ theo mức nhớ vững (nhớ được
          từ 1 tuần trở lên), không theo số lần lật thẻ; từ quên sẽ làm phần đó
          thu lại. 3 sao là đã chinh phục.
        </p>
      )}
    </div>
  );
}
