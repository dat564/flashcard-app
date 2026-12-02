import { applyT } from "./globe";
import { sampleWorld } from "./worldmap";

// Vẽ quả cầu bằng cách, với mỗi điểm ảnh trong hình tròn, tìm điểm tương ứng trên mặt cầu (theo hướng xoay M)
// rồi lấy mẫu từ bản đồ dựng sẵn. Một lần duyệt điểm ảnh/khung hình, không tạo đối tượng trong vòng lặp → rất mượt.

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

// atan2 xấp xỉ nhanh (sai số < 1e-4 rad ≈ 0,006°, nhỏ hơn nhiều so với một ô của bản đồ): rẻ hơn Math.atan2/asin trong vòng lặp điểm ảnh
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
        terrain: [166, 157, 127],
        atmo: [255, 255, 255],
        dark: false,
      };
}

// regions[i] = { pct, learned, stars } theo cùng thứ tự với world.regions; sel = chỉ số vùng đang chọn (-1: không)
export function renderGlobe({ world, M, N, buf, pal, regions, sel = -1 }) {
  const { W, H, ratio, lab, q, terrain } = world;
  const c = N / 2,
    rad = c * DISK;
  const pixelDeg = DEG / rad; // số độ trên mặt cầu ứng với 1 điểm ảnh (ở tâm)
  const n = regions.length;
  // màu từng vùng (đất nền, phần đã chinh phục)
  const baseC = new Array(n),
    fillC = new Array(n),
    pct = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = regions[i];
    baseC[i] =
      r.learned > 0 ? (r.stars === 3 ? pal.fill3 : pal.explored) : pal.fog;
    fillC[i] = r.stars === 3 ? pal.fill3 : pal.fill;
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
      // điểm trên mặt cầu (hệ của cầu) = M^T · (x, y, z)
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

      // ----- biển -----
      let shelf = 1 - (r - 1) * 2; // thềm lục địa: nước nông quanh bờ
      shelf = shelf < 0 ? 0 : shelf > 1 ? 1 : shelf;
      shelf *= shelf * 0.85;
      let R = deepR + (shR - deepR) * shelf,
        G = deepG + (shG - deepG) * shelf,
        B = deepB + (shB - deepB) * shelf;
      // kinh/vĩ tuyến mờ trên mặt biển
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
      let spec = 0.2;
      const dl2 = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2];

      // ----- đất -----
      const tl = clamp01((1 - r) / 0.03 + 0.5); // độ phủ đất (khử răng cưa bờ biển)
      if (tl > 0) {
        // vùng = ô có tỉ lệ nhỏ nhất trong 4 ô lân cận; q = thứ hạng "từ tâm ra bờ" (lấy lớn nhất để sát bờ không bị lệch)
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
        // q nội suy chỉ trên các ô là đất (ô biển không có q) để ranh giới "đã chinh phục" mượt, không răng cưa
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
        const ff = clamp01((pct[li] - qq) / 0.04 + 0.5); // phần đã chinh phục lan từ trung tâm ra
        let lr = base[0] + (fill[0] - base[0]) * ff,
          lg = base[1] + (fill[1] - base[1]) * ff,
          lb = base[2] + (fill[2] - base[2]) * ff;
        const h00 = terrain[t00], h10 = terrain[t10], h01 = terrain[t01], h11 = terrain[t11];
        const elevation =
          ((h00 * (1 - fx) + h10 * fx) * (1 - fy) +
            (h01 * (1 - fx) + h11 * fx) * fy) / 255;
        const west = terrain[v0 * W + ((u0 + W - 1) % W)];
        const east = terrain[v0 * W + ((u0 + 1) % W)];
        const north = terrain[Math.max(0, v0 - 1) * W + u0];
        const south = terrain[Math.min(H - 1, v0 + 1) * W + u0];
        const hillshade = Math.min(
          1.18,
          Math.max(0.82, 1 + ((west - east) * 0.72 + (north - south) * 0.48) / 255)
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
        const inland = clamp01((1 - r) * 1.4);
        const relief = 0.88 + 0.12 * inland; // vào sâu trong đất hơi sáng hơn: có chiều sâu
        lr *= relief;
        lg *= relief;
        lb *= relief;
        const ring = clamp01(1 - (1 - r) / 0.1) * 0.4; // viền bờ biển
        lr += (coR - lr) * ring;
        lg += (coG - lg) * ring;
        lb += (coB - lb) * ring;
        if (li === sel) {
          lr += (255 - lr) * 0.1;
          lg += (255 - lg) * 0.1;
          lb += (255 - lb) * 0.1;
          const edge = clamp01(1 - (1 - r) / 0.06); // đường viền nổi bật quanh vùng đang chọn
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

      // ----- ánh sáng: tối dần về rìa + điểm sáng -----
      const shade = 0.78 + 0.22 * Math.sqrt(z);
      let sp = 0;
      if (dl2 > 0.6) {
        const p2 = dl2 * dl2,
          p4 = p2 * p2,
          p8 = p4 * p4;
        sp = p8 * p8 * p2 * spec * 255; // dl2^18 bằng phép nhân, không dùng pow
      }
      R = R * shade * 1.16 + sp;
      G = G * shade * 1.16 + sp;
      B = B * shade * 1.16 + sp;
      const ra = 1 - z,
        rimk = ra * ra * ra * (pal.dark ? 0.32 : 0.18); // ánh sáng khí quyển ở rìa cầu
      R += atR * rimk * 0.6;
      G += atG * rimk * 0.6;
      B += atB * rimk * 0.6;
      const rim = (1 - Math.sqrt(d2)) * rad; // khử răng cưa mép cầu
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
  return s.ratio < 1.3 && s.idx >= 0 ? s.idx : -1; // chạm gần bờ cũng tính, để dễ bấm trên điện thoại
}
