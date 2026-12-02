// Toán xoay cho quả địa cầu: ma trận 3×3 (mảng 9 số, theo hàng) biểu diễn hướng của cầu so với người xem.
// Xoay tích lũy bằng phép nhân ma trận nên kéo theo bất kỳ hướng nào đều xoay mãi được, không bị khóa ở cực.

export const identity = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function matMul(A, B) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
}
export const transpose = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
export const apply = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
];
// M^T · v (đổi từ hệ người xem về hệ của cầu)
export const applyT = (M, v) => [
  M[0] * v[0] + M[3] * v[1] + M[6] * v[2],
  M[1] * v[0] + M[4] * v[1] + M[7] * v[2],
  M[2] * v[0] + M[5] * v[1] + M[8] * v[2],
];

// Xoay `angle` quanh `axis` (vector đơn vị) — công thức Rodrigues
export function rotAxis(axis, angle) {
  const [x, y, z] = axis;
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ];
}

// Tách ma trận xoay thành (trục, góc)
export function axisAngle(R) {
  const tr = R[0] + R[4] + R[8];
  const angle = Math.acos(Math.min(1, Math.max(-1, (tr - 1) / 2)));
  if (angle < 1e-7) return { axis: [0, 1, 0], angle: 0 };
  if (angle > Math.PI - 1e-4) {
    // gần 180°: lấy trục từ đường chéo
    const d = [R[0], R[4], R[8]];
    const i = d.indexOf(Math.max(...d));
    const a = [0, 0, 0];
    a[i] = Math.sqrt(Math.max(0, (d[i] + 1) / 2));
    const j = (i + 1) % 3, k = (i + 2) % 3;
    a[j] = (R[i * 3 + j] + R[j * 3 + i]) / (4 * a[i] || 1);
    a[k] = (R[i * 3 + k] + R[k * 3 + i]) / (4 * a[i] || 1);
    const l = Math.hypot(...a) || 1;
    return { axis: a.map((v) => v / l), angle };
  }
  const s = 2 * Math.sin(angle);
  return { axis: [(R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s], angle };
}

// Chống trôi số học sau nhiều phép nhân: giữ ma trận trực chuẩn (Gram–Schmidt theo hàng)
export function orthonormalize(M) {
  const n = (v) => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const r0 = n([M[0], M[1], M[2]]);
  let r1 = [M[3], M[4], M[5]];
  const d = r0[0] * r1[0] + r0[1] * r1[1] + r0[2] * r1[2];
  r1 = n([r1[0] - d * r0[0], r1[1] - d * r0[1], r1[2] - d * r0[2]]);
  const r2 = [r0[1] * r1[2] - r0[2] * r1[1], r0[2] * r1[0] - r0[0] * r1[2], r0[0] * r1[1] - r0[1] * r1[0]];
  return [...r0, ...r1, ...r2];
}

// Hướng "thẳng đứng" đưa điểm c (vector đơn vị trên cầu) ra giữa mặt trước, cực Bắc hướng lên
export function levelRotation(c) {
  const h = Math.hypot(c[0], c[2]);
  const yaw = h < 1e-9 ? 0 : Math.atan2(-c[0], c[2]);
  const pitch = Math.atan2(c[1], h);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Rx = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  return matMul(Rx, Ry);
}
