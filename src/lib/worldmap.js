// Bản đồ thế giới cho quả địa cầu: mỗi chủ đề là một "vùng đất" có DIỆN TÍCH tỉ lệ với số từ của chủ đề,
// ngăn cách nhau bằng biển. Dựng một lần thành "ảnh nền" (equirectangular) rồi canvas chỉ việc lấy mẫu khi xoay.
// Cách dựng: mỗi vùng là một "hình tròn" trên mặt cầu bán kính r_i ∝ √(số từ) (diện tích ∝ số từ), méo bằng nhiễu
// để bờ biển tự nhiên; điểm thuộc vùng có tỉ lệ d_i / r_i nhỏ nhất, là đất nếu tỉ lệ đó < 1.

export const MAP_W = 768;
export const MAP_H = 384;
const LAND_TARGET = 0.42; // tỉ lệ diện tích mặt cầu là đất
const STRAIT = 0.07; // hai vùng giáp nhau: dải "eo biển" mỏng ở giữa

function hash3(x, y, z, seed) {
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(z, 2147483647) ^
    Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, z, seed) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const fx = fade(x - xi),
    fy = fade(y - yi),
    fz = fade(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, seed);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz
  );
}
// nhiễu fractal trong [-1, 1]
const fbm = (x, y, z, oct, seed) => {
  let a = 0,
    amp = 0.5,
    f = 1,
    norm = 0;
  for (let o = 0; o < oct; o++, amp *= 0.5, f *= 2.05) {
    a += amp * vnoise(x * f, y * f, z * f, seed + o * 31);
    norm += amp;
  }
  return (a / norm) * 2 - 1;
};

// 12 đỉnh khối 20 mặt đều làm hạt giống, sắp theo "điểm xa nhất": vùng lớn nhất nhận vị trí tách biệt nhất
function seedOrder() {
  const P = (1 + Math.sqrt(5)) / 2;
  const v = [
    [0, 1, P],
    [0, -1, P],
    [0, 1, -P],
    [0, -1, -P],
    [1, P, 0],
    [-1, P, 0],
    [1, -P, 0],
    [-1, -P, 0],
    [P, 0, 1],
    [-P, 0, 1],
    [P, 0, -1],
    [-P, 0, -1],
  ].map((a) => {
    const l = Math.hypot(...a);
    return a.map((x) => x / l);
  });
  // xoay bộ hạt giống sao cho hai cực (±Y) rơi vào tâm một mặt của khối 20 mặt = ngã ba giữa 3 vùng, tức là biển.
  // Như vậy không có vùng đất nào bị bản đồ phẳng làm méo ở cực.
  const f = (() => {
    const c = [
      v[0][0] + v[1][0] + v[8][0],
      v[0][1] + v[1][1] + v[8][1],
      v[0][2] + v[1][2] + v[8][2],
    ];
    const l = Math.hypot(...c);
    return c.map((x) => x / l);
  })();
  const ax = [f[2], 0, -f[0]]; // f × (0,1,0)
  const al = Math.hypot(...ax) || 1;
  const k = [ax[0] / al, 0, ax[2] / al];
  const ang = Math.acos(Math.max(-1, Math.min(1, f[1])));
  const cs = Math.cos(ang),
    sn = Math.sin(ang);
  const rot = (p) => {
    const kp = k[0] * p[0] + k[2] * p[2]; // k·p (k.y = 0)
    const kx = [-k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1]]; // k × p
    return [
      p[0] * cs + kx[0] * sn + k[0] * kp * (1 - cs),
      p[1] * cs + kx[1] * sn,
      p[2] * cs + kx[2] * sn + k[2] * kp * (1 - cs),
    ];
  };
  for (let i = 0; i < v.length; i++) v[i] = rot(v[i]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const out = [0];
  while (out.length < 12) {
    let best = -1,
      bd = -2;
    for (let i = 0; i < 12; i++) {
      if (out.includes(i)) continue;
      const d = Math.min(...out.map((j) => 1 - dot(v[i], v[j]))); // xa vùng đã chọn nhất
      if (d > bd + 1e-9) {
        bd = d;
        best = i;
      }
    }
    out.push(best);
  }
  return out.map((i) => v[i]);
}

// weights: số từ của từng vùng (theo thứ tự regions). Trả về bản đồ đã dựng + thông tin từng vùng.
export function buildWorld(weights, seed = 11) {
  const n = weights.length;
  const W = MAP_W,
    H = MAP_H,
    T = W * H;
  const order = [...weights.keys()].sort((a, b) => weights[b] - weights[a]);
  const slots = seedOrder();
  const seeds = new Array(n);
  order.forEach((reg, k) => (seeds[reg] = slots[k % slots.length]));
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;

  // vị trí từng texel + nhiễu (tính một lần, dùng lại khi hiệu chỉnh diện tích)
  const px = new Float32Array(T),
    py = new Float32Array(T),
    pz = new Float32Array(T),
    terrain = new Uint8Array(T),
    mult = new Float32Array(T),
    area = new Float32Array(T),
    isl = new Float32Array(T);
  let areaSum = 0;
  for (let v = 0; v < H; v++) {
    const lat = Math.PI / 2 - ((v + 0.5) / H) * Math.PI;
    const cl = Math.cos(lat),
      sl = Math.sin(lat);
    for (let u = 0; u < W; u++) {
      const lon = ((u + 0.5) / W) * 2 * Math.PI - Math.PI;
      const x = cl * Math.sin(lon),
        y = sl,
        z = cl * Math.cos(lon);
      const i = v * W + u;
      // làm méo vị trí để bờ biển uốn lượn, có mũi đất, vịnh
      const wx = fbm(x * 1.7 + 3.1, y * 1.7, z * 1.7, 2, seed + 1);
      const wy = fbm(x * 1.7, y * 1.7 + 5.3, z * 1.7, 2, seed + 2);
      const wz = fbm(x * 1.7, y * 1.7, z * 1.7 + 7.7, 2, seed + 3);
      const qx = x + 0.34 * wx,
        qy = y + 0.34 * wy,
        qz = z + 0.34 * wz;
      const l = Math.hypot(qx, qy, qz);
      px[i] = qx / l;
      py[i] = qy / l;
      pz[i] = qz / l;
      const elevation = fbm(x * 4.2 + 2.4, y * 4.2, z * 4.2, 3, seed + 12);
      const ridgeNoise = fbm(x * 10.5, y * 10.5 + 6, z * 10.5, 3, seed + 15);
      const ridges = 1 - Math.abs(ridgeNoise);
      terrain[i] = Math.round(
        Math.min(
          1,
          Math.max(0, 0.5 + elevation * 0.3 + (ridges - 0.5) * 0.28)
        ) * 255
      );
      // bờ biển: nhiễu thấp tần (hình dáng chung) + nhiễu cao tần (mũi đất, vịnh nhỏ)
      mult[i] =
        1 +
        0.34 * fbm(x * 3.2, y * 3.2 + 1.9, z * 3.2, 3, seed + 4) +
        0.2 * fbm(x * 8.5, y * 8.5, z * 8.5 + 3, 3, seed + 6) +
        0.09 * fbm(x * 21, y * 21 + 4, z * 21, 2, seed + 10);
      isl[i] = fbm(x * 7.1 + 2, y * 7.1, z * 7.1 + 4, 2, seed + 5); // nơi nào có đảo nhỏ ngoài khơi
      area[i] = cl; // trọng số diện tích theo vĩ độ
      areaSum += cl;
    }
  }

  const ratioF = new Float32Array(T),
    labArr = new Uint8Array(T),
    second = new Float32Array(T);
  const rs = new Float64Array(n); // bán kính từng vùng (đơn vị khoảng cách dây cung)
  for (let i = 0; i < n; i++)
    rs[i] = 2.2 * Math.sqrt(LAND_TARGET * (weights[i] / sumW));
  // phân loại mọi texel (hoặc lưới thưa khi hiệu chỉnh): vùng gần nhất theo tỉ lệ d/r
  const classify = (stride) => {
    for (let v = 0; v < H; v += stride)
      for (let u = 0; u < W; u += stride) {
        const t = v * W + u;
        let b = 1e9,
          s2 = 1e9,
          bi = 0;
        for (let i = 0; i < n; i++) {
          const d = Math.sqrt(
            Math.max(
              0,
              2 -
                2 *
                  (px[t] * seeds[i][0] +
                    py[t] * seeds[i][1] +
                    pz[t] * seeds[i][2])
            )
          );
          const qq = d / (rs[i] * mult[t]);
          if (qq < b) {
            s2 = b;
            b = qq;
            bi = i;
          } else if (qq < s2) s2 = qq;
        }
        ratioF[t] = b;
        second[t] = s2;
        labArr[t] = bi + 1;
      }
  };
  // đất = trong bán kính vùng (trừ dải eo biển giữa hai vùng giáp nhau) hoặc đảo nhỏ ngoài khơi
  const landAt = (t) => {
    const r = ratioF[t],
      s2 = second[t];
    if (r < 1) return !(s2 < 1.35 && s2 - r < STRAIT);
    return r < 1.45 && isl[t] > 0.42;
  };
  // hiệu chỉnh: chỉnh bán kính từng vùng để diện tích đất khớp tỉ lệ số từ (gồm cả phần mất do tranh chấp với vùng bên cạnh)
  const STRIDE = 3;
  let sampled = 0;
  for (let v = 0; v < H; v += STRIDE)
    for (let u = 0; u < W; u += STRIDE) sampled += area[v * W + u];
  for (let it = 0; it < 12; it++) {
    classify(STRIDE);
    const got = new Float64Array(n);
    for (let v = 0; v < H; v += STRIDE)
      for (let u = 0; u < W; u += STRIDE) {
        const t = v * W + u;
        if (landAt(t)) got[labArr[t] - 1] += area[t];
      }
    for (let i = 0; i < n; i++) {
      const want = LAND_TARGET * (weights[i] / sumW);
      const have = Math.max(1e-4, got[i] / sampled);
      rs[i] *= Math.min(1.25, Math.max(0.8, Math.pow(want / have, 0.5)));
    }
  }
  classify(1);

  // đóng gói: tỉ lệ (×100, giới hạn 255), eo biển (cho thành biển nông), nhãn vùng
  const ratio = new Uint8Array(T),
    lab = labArr,
    q = new Uint8Array(T);
  const regionTexels = Array.from({ length: n }, () => []);
  const areaOf = new Float64Array(n);
  const cx = new Float64Array(n),
    cy = new Float64Array(n),
    cz = new Float64Array(n);
  for (let t = 0; t < T; t++) {
    let r = ratioF[t];
    const land = landAt(t);
    if (land && r >= 1) r = 0.97; // đảo nhỏ
    else if (!land && r < 1) r = 1.02 + (STRAIT - (second[t] - r)) * 0.5; // eo biển
    ratio[t] = Math.min(255, Math.round(r * 100));
    if (land) {
      // thành phố tập trung ven biển hơn là sâu trong nội địa
      const i = lab[t] - 1;
      regionTexels[i].push(t);
      areaOf[i] += area[t];
      // tâm vùng = trung bình vector các texel đất
      const u = t % W,
        v = (t / W) | 0;
      const lat = Math.PI / 2 - ((v + 0.5) / H) * Math.PI,
        lon = ((u + 0.5) / W) * 2 * Math.PI - Math.PI;
      const cl = Math.cos(lat);
      cx[i] += area[t] * cl * Math.sin(lon);
      cy[i] += area[t] * Math.sin(lat);
      cz[i] += area[t] * cl * Math.cos(lon);
    }
  }
  // q = thứ hạng (theo diện tích) từ tâm vùng ra bờ: phần "đã chinh phục" lan từ trung tâm ra ngoài
  for (let i = 0; i < n; i++) {
    const ts = regionTexels[i].sort((a, b) => ratioF[a] - ratioF[b]);
    let acc = 0;
    for (const t of ts) {
      acc += area[t];
      q[t] = Math.min(255, Math.round((acc / (areaOf[i] || 1)) * 255));
    }
  }
  const regions = Array.from({ length: n }, (_, i) => {
    const l = Math.hypot(cx[i], cy[i], cz[i]) || 1;
    return {
      seed: seeds[i],
      centroid: [cx[i] / l, cy[i] / l, cz[i] / l],
      areaFraction: areaOf[i] / areaSum,
    };
  });
  return {
    W,
    H,
    ratio,
    lab,
    q,
    terrain,
    regions,
    landFraction: regions.reduce((a, r) => a + r.areaFraction, 0),
  };
}

// Lấy mẫu tại một điểm (vector đơn vị) của cầu: { idx (vùng gần nhất, -1 nếu không), ratio, q }
export function sampleWorld(world, wx, wy, wz) {
  const lon = Math.atan2(wx, wz),
    lat = Math.asin(Math.max(-1, Math.min(1, wy)));
  const u = Math.min(
    world.W - 1,
    Math.max(0, Math.floor((lon / (2 * Math.PI) + 0.5) * world.W))
  );
  const v = Math.min(
    world.H - 1,
    Math.max(0, Math.floor((0.5 - lat / Math.PI) * world.H))
  );
  const t = v * world.W + u;
  return {
    idx: world.lab[t] - 1,
    ratio: world.ratio[t] / 100,
    q: world.q[t] / 255,
  };
}
