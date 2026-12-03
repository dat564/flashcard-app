// Bản đồ mây (equirectangular), dựng một lần từ nhiễu 3D nên khép kín, không có đường nối.
export const CLOUD_W = 256;
export const CLOUD_H = 128;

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
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let cache = null;
export function getCloudMap(seed = 23) {
  if (cache) return cache;
  const W = CLOUD_W,
    H = CLOUD_H;
  const data = new Uint8Array(W * H);
  for (let v = 0; v < H; v++) {
    const lat = Math.PI / 2 - ((v + 0.5) / H) * Math.PI;
    const cl = Math.cos(lat),
      sl = Math.sin(lat);
    for (let u = 0; u < W; u++) {
      const lon = ((u + 0.5) / W) * 2 * Math.PI - Math.PI;
      const x = cl * Math.sin(lon),
        y = sl,
        z = cl * Math.cos(lon);
      // làm méo nhẹ để mây cuộn thành dải xoáy tự nhiên
      const wp = fbm(x * 1.5 + 3, y * 1.5, z * 1.5, 2, seed) * 0.35;
      let d =
        fbm(x * 2.4 + wp, y * 2.8 - wp, z * 2.4 + wp * 0.5, 5, seed + 9) * 0.5 +
        0.5;
      d += 0.07 * Math.cos(lat * 5); // nhiều mây hơn quanh xích đạo
      data[v * W + u] = Math.round(smooth(0.5, 0.74, d) * 255);
    }
  }
  cache = { W, H, data };
  return cache;
}
