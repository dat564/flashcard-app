// Dựng đường lộ trình bám theo địa hình của một vùng đất trên quả cầu.
// Trả về { pts: [[x,y,z]...] (điểm trên mặt cầu, theo hệ của cầu), stops: [chỉ số trong pts] }
const BINS = 56;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

const CACHE = new WeakMap(); // world -> Map(idx -> route)

export function buildRegionRoute(world, idx, count = 5) {
  if (!world || idx < 0) return null;
  let m = CACHE.get(world);
  if (!m) CACHE.set(world, (m = new Map()));
  const key = `${idx}:${count}`;
  if (m.has(key)) return m.get(key);
  const r = compute(world, idx, count);
  m.set(key, r);
  return r;
}

function compute(world, idx, count) {
  const { W, H, ratio, lab, terrain, regions } = world;
  const reg = regions[idx];
  if (!reg) return null;
  const c = reg.centroid;
  const theta = Math.acos(clamp(1 - 2 * reg.areaFraction, -1, 1));
  const cosMin = Math.cos(Math.min(Math.PI, theta * 1.15 + 0.02));

  // hệ toạ độ phẳng tại tâm vùng: e = hướng đông, n = hướng bắc
  let e = cross([0, 1, 0], c);
  if (Math.hypot(...e) < 1e-6) e = [1, 0, 0];
  e = norm(e);
  const n = norm(cross(c, e));

  // gom các texel đất của vùng
  const A = [],
    B = [],
    T = [];
  for (let t = 0; t < W * H; t++) {
    if (lab[t] - 1 !== idx || ratio[t] >= 100) continue;
    const u = t % W,
      v = (t / W) | 0;
    const lat = Math.PI / 2 - ((v + 0.5) / H) * Math.PI;
    const lon = ((u + 0.5) / W) * 2 * Math.PI - Math.PI;
    const cl = Math.cos(lat);
    const p = [cl * Math.sin(lon), Math.sin(lat), cl * Math.cos(lon)];
    if (dot(p, c) < cosMin) continue; // bỏ đảo nhỏ ngoài khơi
    A.push(dot(p, e));
    B.push(dot(p, n));
    T.push(terrain[t]);
  }
  if (A.length < 20) return null;

  // trục chính của vùng (PCA)
  const N = A.length;
  let ma = 0,
    mb = 0;
  for (let i = 0; i < N; i++) {
    ma += A[i];
    mb += B[i];
  }
  ma /= N;
  mb /= N;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (let i = 0; i < N; i++) {
    const da = A[i] - ma,
      db = B[i] - mb;
    sxx += da * da;
    syy += db * db;
    sxy += da * db;
  }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let ax = Math.cos(ang),
    ay = Math.sin(ang);
  if (ax + ay < 0) {
    ax = -ax;
    ay = -ay;
  } // đi từ dưới-trái lên trên-phải
  const S = new Float32Array(N),
    L = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const da = A[i] - ma,
      db = B[i] - mb;
    S[i] = da * ax + db * ay;
    L[i] = -da * ay + db * ax;
  }
  const sorted = Array.from(S).sort((a, b) => a - b);
  const s0 = sorted[Math.floor(N * 0.04)],
    s1 = sorted[Math.floor(N * 0.96)];
  if (!(s1 > s0)) return null;

  // chia thành các lát dọc trục: tâm lát + thung lũng (độ cao thấp nhất) + uốn lượn nhẹ
  const bins = Array.from({ length: BINS }, () => ({
    n: 0,
    sl: 0,
    minL: 1e9,
    maxL: -1e9,
    vT: 1e9,
    vL: 0,
  }));
  for (let i = 0; i < N; i++) {
    const b = Math.floor(((S[i] - s0) / (s1 - s0)) * BINS);
    if (b < 0 || b >= BINS) continue;
    const q = bins[b];
    q.n++;
    q.sl += L[i];
    if (L[i] < q.minL) q.minL = L[i];
    if (L[i] > q.maxL) q.maxL = L[i];
    if (T[i] < q.vT) {
      q.vT = T[i];
      q.vL = L[i];
    }
  }
  const pts2 = [];
  bins.forEach((q, b) => {
    if (!q.n) return;
    const half = (q.maxL - q.minL) / 2;
    const mid = (q.maxL + q.minL) / 2;
    let l =
      0.5 * (q.sl / q.n) +
      0.25 * q.vL +
      0.25 * mid +
      // càng nhiều chặng đường càng ngoằn ngoèo để các chấm không chồng nhau
      (count > 7 ? 0.62 : 0.2) *
        half *
        Math.sin((b / BINS) * Math.PI * (count > 11 ? 5 : count > 7 ? 4 : 3));
    l = clamp(l, q.minL + half * 0.15, q.maxL - half * 0.15);
    pts2.push({ s: s0 + ((b + 0.5) / BINS) * (s1 - s0), l });
  });
  if (pts2.length < 5) return null;
  for (let pass = 0; pass < 3; pass++)
    for (let i = 1; i < pts2.length - 1; i++)
      pts2[i].l = (pts2[i - 1].l + 2 * pts2[i].l + pts2[i + 1].l) / 4;

  // về lại 3D trên mặt cầu
  const pts = pts2.map(({ s, l }) => {
    const a = ma + s * ax - l * ay;
    const b = mb + s * ay + l * ax;
    const h = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    return norm([
      a * e[0] + b * n[0] + h * c[0],
      a * e[1] + b * n[1] + h * c[1],
      a * e[2] + b * n[2] + h * c[2],
    ]);
  });

  // các chặng chia đều theo chiều dài đường
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(
      cum[i - 1] +
        Math.hypot(
          pts[i][0] - pts[i - 1][0],
          pts[i][1] - pts[i - 1][1],
          pts[i][2] - pts[i - 1][2]
        )
    );
  const total = cum[cum.length - 1] || 1;
  const stops = Array.from({ length: count }, (_, k) => {
    const f = count > 1 ? 0.02 + (0.96 * k) / (count - 1) : 0.5;
    let best = 0;
    for (let i = 0; i < cum.length; i++)
      if (Math.abs(cum[i] / total - f) < Math.abs(cum[best] / total - f))
        best = i;
    return best;
  });
  return { pts, stops };
}
