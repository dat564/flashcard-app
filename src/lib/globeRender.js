import { applyT } from "./globe";
import { sampleWorld } from "./worldmap";

// Vẽ quả cầu bằng cách, với mỗi điểm ảnh trong hình tròn, tìm điểm tương ứng trên mặt cầu (theo hướng xoay M)
// rồi lấy mẫu từ bản đồ dựng sẵn + thêm nhiễu chi tiết tính tại chỗ (bờ biển lởm chởm, đồi núi) nên nét ở mọi mức zoom.

export const DISK = 0.94; // bán kính hình cầu so với nửa cạnh canvas (chừa chỗ cho vầng sáng)
const INV2PI = 1 / (2 * Math.PI),
  INVPI = 1 / Math.PI,
  DEG = 180 / Math.PI;
const LIGHT = (() => {
  const v = [-0.45, 0.55, 0.7];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const clampR = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

// ---- nhiễu giá trị 3D (rẻ, không cấp phát) ----
function hash3(x, y, z) {
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  let fx = x - xi,
    fy = y - yi,
    fz = z - zi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash3(xi, yi, zi),
    b = hash3(xi + 1, yi, zi),
    c = hash3(xi, yi + 1, zi),
    d = hash3(xi + 1, yi + 1, zi),
    e = hash3(xi, yi, zi + 1),
    f = hash3(xi + 1, yi, zi + 1),
    g = hash3(xi, yi + 1, zi + 1),
    h = hash3(xi + 1, yi + 1, zi + 1);
  const x00 = a + (b - a) * fx,
    x10 = c + (d - c) * fx,
    x01 = e + (f - e) * fx,
    x11 = g + (h - g) * fx;
  const y0 = x00 + (x10 - x00) * fy,
    y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

// atan2 xấp xỉ nhanh (sai số < 1e-4 rad)
function atan2f(y, x) {
  const ax = x < 0 ? -x : x,
    ay = y < 0 ? -y : y;
  const mx = ax > ay ? ax : ay,
    mn = ax > ay ? ay : ax;
  if (mx === 0) return 0;
  const a = mn / mx,
    s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.57079637 - r;
  if (x < 0) r = 3.14159274 - r;
  return y < 0 ? -r : r;
}

const hex = (s) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((s || "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
};
const mix = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// Bảng màu theo giao diện sáng/tối, pha nhẹ màu chủ đạo của app vào biển
export function makePalette({ surface, accent } = {}) {
  const s = hex(surface) || [255, 255, 255];
  const a = hex(accent) || [79, 70, 229];
  const dark = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2] < 110;
  return dark
    ? {
        deep: mix([9, 20, 52], a, 0.1),
        shallow: mix([24, 50, 104], a, 0.1),
        grid: [120, 150, 215],
        fog: [40, 44, 58],
        explored: [36, 58, 54],
        fill: [30, 70, 62],
        fill3: [38, 84, 70],
        coast: [8, 14, 26],
        sel: a,
        gold: [214, 156, 32],
        terrain: [116, 137, 126],
        atmo: [96, 150, 255],
        dark: true,
      }
    : {
        deep: mix([35, 91, 145], a, 0.1),
        shallow: mix([101, 164, 197], a, 0.08),
        grid: [211, 229, 239],
        fog: [208, 211, 194],
        explored: [166, 205, 151],
        fill: [69, 157, 112],
        fill3: [40, 126, 91],
        coast: [77, 126, 129],
        sel: a,
        gold: [226, 170, 44],
        terrain: [166, 157, 127],
        atmo: [255, 255, 255],
        dark: false,
      };
}

// regions[i] = { pct, learned, stars } theo cùng thứ tự với world.regions; sel = chỉ số vùng đang chọn (-1: không)
// zoom: phóng to NGAY TRONG bộ vẽ (nét ở mọi mức); detail: bật nhiễu chi tiết địa hình (chỉ khi đứng yên)
export function renderGlobe({
  world,
  M,
  N,
  buf,
  pal,
  regions,
  sel = -1,
  zoom = 1,
  detail = false,
}) {
  const { W, H, ratio, lab, q, terrain } = world;
  const c = N / 2,
    rad = c * DISK * zoom;
  const pixelDeg = DEG / rad;
  const aa = Math.max(0.008, 0.03 / Math.max(1, zoom)); // độ mịn mép bờ biển
  const gscale = W / 384;
  const n = regions.length;
  const baseC = new Array(n),
    fillC = new Array(n),
    pct = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = regions[i];
    const won = r.stars === 3; // đã chinh phục: đất vàng
    baseC[i] = won ? pal.gold : r.learned > 0 ? pal.explored : pal.fog;
    fillC[i] = won ? pal.gold : pal.fill;
    pct[i] = r.learned > 0 ? r.pct : 0;
  }
  const m0 = M[0],
    m1 = M[1],
    m2 = M[2],
    m3 = M[3],
    m4 = M[4],
    m5 = M[5],
    m6 = M[6],
    m7 = M[7],
    m8 = M[8];
  // hướng ánh sáng trong hệ của cầu (để tạo bóng đồi núi chi tiết)
  const lwx = m0 * LIGHT[0] + m3 * LIGHT[1] + m6 * LIGHT[2],
    lwy = m1 * LIGHT[0] + m4 * LIGHT[1] + m7 * LIGHT[2],
    lwz = m2 * LIGHT[0] + m5 * LIGHT[1] + m8 * LIGHT[2];
  const deepR = pal.deep[0],
    deepG = pal.deep[1],
    deepB = pal.deep[2];
  const shR = pal.shallow[0],
    shG = pal.shallow[1],
    shB = pal.shallow[2];
  const grR = pal.grid[0],
    grG = pal.grid[1],
    grB = pal.grid[2];
  const coR = pal.coast[0],
    coG = pal.coast[1],
    coB = pal.coast[2];
  const seR = pal.sel[0],
    seG = pal.sel[1],
    seB = pal.sel[2];
  const atR = pal.atmo[0],
    atG = pal.atmo[1],
    atB = pal.atmo[2];

  for (let py = 0; py < N; py++) {
    const y = (c - (py + 0.5)) / rad;
    for (let px = 0; px < N; px++) {
      const x = (px + 0.5 - c) / rad;
      const d2 = x * x + y * y;
      const o = py * N + px;
      if (d2 >= 1) {
        buf[o] = 0;
        continue;
      }
      const z = Math.sqrt(1 - d2);
      const wx = m0 * x + m3 * y + m6 * z,
        wy = m1 * x + m4 * y + m7 * z,
        wz = m2 * x + m5 * y + m8 * z;
      const cosLat = Math.sqrt(1 - (wy * wy > 1 ? 1 : wy * wy));
      const lat = atan2f(wy, cosLat),
        lon = atan2f(wx, wz);
      const fu = (lon * INV2PI + 0.5) * W - 0.5,
        fv = (0.5 - lat * INVPI) * H - 0.5;
      const u0f = Math.floor(fu),
        v0f = Math.floor(fv),
        fx = fu - u0f,
        fy = fv - v0f;
      const u0 = ((u0f % W) + W) % W,
        u1 = (u0 + 1) % W;
      const v0 = v0f < 0 ? 0 : v0f >= H ? H - 1 : v0f,
        v1 = v0f + 1 < 0 ? 0 : v0f + 1 >= H ? H - 1 : v0f + 1;
      const t00 = v0 * W + u0,
        t10 = v0 * W + u1,
        t01 = v1 * W + u0,
        t11 = v1 * W + u1;
      const r00 = ratio[t00],
        r10 = ratio[t10],
        r01 = ratio[t01],
        r11 = ratio[t11];
      const r =
        ((r00 * (1 - fx) + r10 * fx) * (1 - fy) +
          (r01 * (1 - fx) + r11 * fx) * fy) *
        0.01;

      // ----- bờ biển lởm chởm: nhiễu nhiều tầng quanh đường bờ -----
      let rd = r;
      if (r > 0.7 && r < 1.3) {
        const cn =
          noise3(wx * 10, wy * 10, wz * 10) -
          0.5 +
          0.55 * (noise3(wx * 31 + 7, wy * 31, wz * 31) - 0.5) +
          0.3 * (noise3(wx * 83, wy * 83 + 3, wz * 83) - 0.5);
        rd = r + 0.11 * cn;
      }

      // ----- biển -----
      let shelf = 1 - (r - 1) * 2;
      shelf = shelf < 0 ? 0 : shelf > 1 ? 1 : shelf;
      shelf *= shelf * 0.85;
      let R = deepR + (shR - deepR) * shelf,
        G = deepG + (shG - deepG) * shelf,
        B = deepB + (shB - deepB) * shelf;
      const latDeg = lat * DEG,
        lonDeg = lon * DEG;
      let a = lonDeg % 30;
      a = a < 0 ? a + 30 : a;
      if (a > 15) a = 30 - a;
      let b = Math.abs(latDeg - Math.round(latDeg / 30) * 30);
      const dl = cosLat > 0.18 ? Math.min(a * cosLat, b) : b;
      const gw = pixelDeg * 0.85;
      if (dl < gw && r > 1.02) {
        const k = (1 - dl / gw) * 0.3;
        R += (grR - R) * k;
        G += (grG - G) * k;
        B += (grB - B) * k;
      }
      // quầng vàng quanh vùng đã chinh phục
      if (r > 0.9 && r < 1.5 && regions[lab[t00] - 1]?.stars === 3) {
        const k = clamp01(1 - (r - 1) / 0.5);
        const glow = k * k * k * 0.85;
        R += (255 - R) * glow;
        G += (196 - G) * glow;
        B += (52 - B) * glow;
      }
      let spec = 0.2;
      const dl2 = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2];

      // ----- đất -----
      const tl = clamp01((1 - rd) / aa + 0.5);
      if (tl > 0) {
        let li = lab[t00] - 1,
          best = r00;
        if (r10 < best) {
          best = r10;
          li = lab[t10] - 1;
        }
        if (r01 < best) {
          best = r01;
          li = lab[t01] - 1;
        }
        if (r11 < best) {
          li = lab[t11] - 1;
        }
        const w00 = (1 - fx) * (1 - fy) * (r00 < 100 ? 1 : 0),
          w10 = fx * (1 - fy) * (r10 < 100 ? 1 : 0);
        const w01 = (1 - fx) * fy * (r01 < 100 ? 1 : 0),
          w11 = fx * fy * (r11 < 100 ? 1 : 0);
        const wsum = w00 + w10 + w01 + w11;
        const qq =
          wsum > 1e-6
            ? ((q[t00] * w00 + q[t10] * w10 + q[t01] * w01 + q[t11] * w11) /
                wsum) *
              (1 / 255)
            : 1;
        const base = baseC[li],
          fill = fillC[li];
        const ff = clamp01((pct[li] - qq) / 0.04 + 0.5);
        let lr = base[0] + (fill[0] - base[0]) * ff,
          lg = base[1] + (fill[1] - base[1]) * ff,
          lb = base[2] + (fill[2] - base[2]) * ff;
        const h00 = terrain[t00],
          h10 = terrain[t10],
          h01 = terrain[t01],
          h11 = terrain[t11];
        const elevation =
          ((h00 * (1 - fx) + h10 * fx) * (1 - fy) +
            (h01 * (1 - fx) + h11 * fx) * fy) /
          255;
        // độ dốc theo nội suy song tuyến (mượt, không còn khối vuông)
        const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy;
        const gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
        const hillshade = clampR(
          1 + ((-1.44 * gx - 0.96 * gy) * gscale) / 255,
          0.8,
          1.2
        );
        const highland = clamp01((elevation - 0.58) * 3.2);
        const peak = clamp01((elevation - 0.78) * 3.8);
        const terrainMix = highland * 0.16 + peak * 0.12;
        lr *= hillshade;
        lg *= hillshade;
        lb *= hillshade;
        lr += (pal.terrain[0] - lr) * terrainMix;
        lg += (pal.terrain[1] - lg) * terrainMix;
        lb += (pal.terrain[2] - lb) * terrainMix;

        // ----- chi tiết gồ ghề tính tại chỗ (đồi, núi, khe) -----
        if (detail) {
          const s1 = 0.6 / 18,
            s2 = 0.6 / 47,
            s3 = 0.6 / 120;
          const n1 = noise3(wx * 18, wy * 18, wz * 18),
            n2 = noise3(wx * 47 + 3, wy * 47, wz * 47),
            n3 = noise3(wx * 120, wy * 120 + 1, wz * 120);
          const k1 = noise3(
              (wx + lwx * s1) * 18,
              (wy + lwy * s1) * 18,
              (wz + lwz * s1) * 18
            ),
            k2 = noise3(
              (wx + lwx * s2) * 47 + 3,
              (wy + lwy * s2) * 47,
              (wz + lwz * s2) * 47
            ),
            k3 = noise3(
              (wx + lwx * s3) * 120,
              (wy + lwy * s3) * 120 + 1,
              (wz + lwz * s3) * 120
            );
          const sh = (n1 - k1) * 1.3 + (n2 - k2) * 0.8 + (n3 - k3) * 0.5;
          const bump = (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.3;
          const dsh = clampR(1 + sh * 0.45, 0.7, 1.3) * (1 + bump * 0.18);
          lr *= dsh;
          lg *= dsh;
          lb *= dsh;
        }

        const inland = clamp01((1 - rd) * 1.4);
        const relief = 0.88 + 0.12 * inland;
        lr *= relief;
        lg *= relief;
        lb *= relief;
        const won = regions[li].stars === 3;
        const ring = clamp01(1 - (1 - rd) / 0.1) * (won ? 0.85 : 0.4);
        lr += ((won ? 255 : coR) - lr) * ring;
        lg += ((won ? 240 : coG) - lg) * ring;
        lb += ((won ? 170 : coB) - lb) * ring;
        if (li === sel) {
          lr += (255 - lr) * 0.1;
          lg += (255 - lg) * 0.1;
          lb += (255 - lb) * 0.1;
          const edge = clamp01(1 - (1 - rd) / 0.06);
          const e = edge * edge;
          lr += (seR - lr) * e;
          lg += (seG - lg) * e;
          lb += (seB - lb) * e;
        }
        R += (lr - R) * tl;
        G += (lg - G) * tl;
        B += (lb - B) * tl;
        spec = 0.2 + (0.05 - 0.2) * tl;
      }

      // ----- ánh sáng -----
      const shade = 0.78 + 0.22 * Math.sqrt(z);
      let sp = 0;
      if (dl2 > 0.6) {
        const p2 = dl2 * dl2,
          p4 = p2 * p2,
          p8 = p4 * p4;
        sp = p8 * p8 * p2 * spec * 255;
      }
      R = R * shade * 1.16 + sp;
      G = G * shade * 1.16 + sp;
      B = B * shade * 1.16 + sp;
      const ra = 1 - z,
        rimk = ra * ra * ra * (pal.dark ? 0.32 : 0.18);
      R += atR * rimk * 0.6;
      G += atG * rimk * 0.6;
      B += atB * rimk * 0.6;
      const rim = (1 - Math.sqrt(d2)) * rad;
      const alpha = rim >= 1 ? 255 : rim <= 0 ? 0 : (rim * 255) | 0;
      buf[o] =
        (alpha << 24) |
        ((B > 255 ? 255 : B) << 16) |
        ((G > 255 ? 255 : G) << 8) |
        (R > 255 ? 255 : R);
    }
  }
}

// Vị trí một điểm của cầu trên màn hình: { x, y, z } với x, y ∈ [-1, 1] (y hướng lên), z > 0 là mặt trước
export function projectPoint(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

// Chạm vào (nx, ny) trong hình tròn đơn vị (ny hướng lên): trả về chỉ số vùng, hoặc -1 nếu chạm ra ngoài / biển xa
export function pickRegion(world, M, nx, ny) {
  const d2 = nx * nx + ny * ny;
  if (d2 > 1) return -1;
  const w = applyT(M, [nx, ny, Math.sqrt(1 - d2)]);
  const s = sampleWorld(world, w[0], w[1], w[2]);
  return s.ratio < 1.3 && s.idx >= 0 ? s.idx : -1;
}
