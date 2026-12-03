// Vẽ quả cầu bằng GPU (WebGL2): chi tiết địa hình có ở MỌI khung hình (không còn "giật" khi dừng zoom/xoay),
// thêm sóng biển, mây trôi và hào quang vàng cho vùng đất đã chinh phục.
// Máy không hỗ trợ → createGlobeGL() trả về null, ConquestMap dùng lại bộ vẽ CPU (globeRender.js).
import { DISK } from "./globeRender";

const MAX_REGIONS = 16;
const NOISE = 64; // cạnh khối nhiễu 3D (lặp lại)

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;

uniform sampler2D uMap;   // r = tỉ lệ bờ, g = nhãn vùng, b = thứ hạng từ tâm, a = độ cao
uniform sampler3D uNoise;
uniform mat3 uM;
uniform float uN, uZoom, uTime, uDark;
uniform int uSel;
uniform vec3 uDeep, uShallow, uGrid, uCoast, uSelColor, uTerrain, uAtmo;
uniform vec3 uBase[${MAX_REGIONS}];
uniform vec3 uFill[${MAX_REGIONS}];
uniform vec2 uInfo[${MAX_REGIONS}]; // x = phần đã chiếm, y = 1 nếu đã chinh phục
out vec4 outColor;

const float DISK = ${DISK.toFixed(4)};
const float PI = 3.14159265;
const vec3 LIGHT = normalize(vec3(-0.45, 0.55, 0.7));

float noise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / ${NOISE}.0).r;
}

// mật độ mây tại điểm w trên cầu (mây tự trôi quanh trục Bắc - Nam)
float clouds(vec3 w) {
  float a = uTime * 0.012;
  vec3 p = vec3(cos(a) * w.x + sin(a) * w.z, w.y, -sin(a) * w.x + cos(a) * w.z);
  vec3 warp = vec3(noise(p * 3.1 + 11.0), noise(p * 3.1 + 23.0), noise(p * 3.1 + 37.0)) - 0.5;
  p += warp * 0.34;
  p.y *= 1.7; // kéo thành dải theo vĩ độ
  float f = 0.46 * noise(p * 3.4 + vec3(0.0, uTime * 0.004, 0.0))
          + 0.27 * noise(p * 7.3 + 5.0)
          + 0.15 * noise(p * 15.7 + 9.0)
          + 0.08 * noise(p * 33.0 + vec3(uTime * 0.02))
          + 0.04 * noise(p * 71.0);
  return smoothstep(0.52, 0.74, f);
}

// độ cao mặt sóng: hai lớp gợn chạy ngược hướng nhau + sóng lừng
float waves(vec3 w) {
  float t = uTime;
  vec3 s = w + 0.012 * vec3(noise(w * 17.0 + t * 0.12), noise(w * 17.0 + 31.0 - t * 0.1), noise(w * 17.0 + 57.0));
  return 0.55 * noise(s * 58.0 + vec3(t * 0.75, t * 0.22, -t * 0.4))
       + 0.30 * noise(s * 103.0 - vec3(t * 0.55, -t * 0.8, t * 0.35))
       + 0.15 * noise(s * 24.0 + vec3(-t * 0.2, t * 0.14, t * 0.2));
}

void main() {
  float c = uN * 0.5, rad = c * DISK * uZoom;
  vec2 xy = (gl_FragCoord.xy - c) / rad;
  float d2 = dot(xy, xy);
  if (d2 >= 1.0) { outColor = vec4(0.0); return; }
  float z = sqrt(1.0 - d2);
  vec3 v = vec3(xy, z);
  vec3 w = uM * v;
  vec3 lw = uM * LIGHT;
  float cosLat = sqrt(max(0.0, 1.0 - w.y * w.y));
  float lat = asin(clamp(w.y, -1.0, 1.0)), lon = atan(w.x, w.z);

  ivec2 size = textureSize(uMap, 0);
  float fu = (lon / (2.0 * PI) + 0.5) * float(size.x) - 0.5;
  float fv = (0.5 - lat / PI) * float(size.y) - 0.5;
  float u0f = floor(fu), v0f = floor(fv), fx = fu - u0f, fy = fv - v0f;
  int u0 = (int(u0f) + size.x) % size.x, u1 = (u0 + 1) % size.x;
  int v0 = clamp(int(v0f), 0, size.y - 1), v1 = clamp(int(v0f) + 1, 0, size.y - 1);
  vec4 t00 = texelFetch(uMap, ivec2(u0, v0), 0), t10 = texelFetch(uMap, ivec2(u1, v0), 0);
  vec4 t01 = texelFetch(uMap, ivec2(u0, v1), 0), t11 = texelFetch(uMap, ivec2(u1, v1), 0);
  vec4 bw = vec4((1.0 - fx) * (1.0 - fy), fx * (1.0 - fy), (1.0 - fx) * fy, fx * fy);
  vec4 rr = vec4(t00.r, t10.r, t01.r, t11.r) * 2.55;
  float r = dot(rr, bw);

  // bờ biển lởm chởm
  float rd = r;
  if (r > 0.7 && r < 1.3) {
    float cn = noise(w * 10.0) - 0.5
             + 0.55 * (noise(w * 31.0 + vec3(7.0, 0.0, 0.0)) - 0.5)
             + 0.3 * (noise(w * 83.0 + vec3(0.0, 3.0, 0.0)) - 0.5);
    rd = r + 0.11 * cn;
  }

  int l00 = int(t00.g * 255.0 + 0.5) - 1, l10 = int(t10.g * 255.0 + 0.5) - 1;
  int l01 = int(t01.g * 255.0 + 0.5) - 1, l11 = int(t11.g * 255.0 + 0.5) - 1;
  float gold = dot(vec4(uInfo[l00].y, uInfo[l10].y, uInfo[l01].y, uInfo[l11].y), bw);
  float pulse = 0.5 + 0.5 * sin(uTime * 2.1);
  float aa = max(0.008, 0.03 / max(1.0, uZoom));
  float tl = clamp((1.0 - rd) / aa + 0.5, 0.0, 1.0);

  vec3 col = vec3(0.0);
  // ----- biển -----
  if (tl < 1.0) {
    float shelf = clamp(1.0 - (r - 1.0) * 2.0, 0.0, 1.0);
    shelf *= shelf * 0.85;
    col = mix(uDeep, uShallow, shelf);

    float h = waves(w);
    float slope = h - waves(w + lw * 0.007);
    col *= 1.0 + (slope * 0.75 + (h - 0.5) * 0.16) * mix(0.6, 1.0, uDark);
    float sun = max(0.0, dot(v, LIGHT));
    float glint = smoothstep(0.1, 0.32, slope);
    col += vec3(150.0, 190.0, 255.0) * glint * (0.03 + 0.42 * pow(sun, 7.0)) * mix(0.5, 1.0, uDark);

    // sóng vỗ: các vòng gợn lan vào bờ
    float off = max(0.0, rd - 1.0);
    if (off < 0.2) {
      float ph = off * 125.0 + uTime * 1.9 + noise(w * 26.0) * 5.0;
      float ring = pow(0.5 + 0.5 * sin(ph), 5.0) * (1.0 - off / 0.2);
      float foam = ring * (0.35 + 0.65 * noise(w * 75.0 + uTime * 0.3));
      col = mix(col, vec3(190.0, 222.0, 245.0), foam * 0.45);
    }

    float latDeg = degrees(lat), lonDeg = degrees(lon);
    float a = mod(lonDeg, 30.0);
    if (a > 15.0) a = 30.0 - a;
    float b = abs(latDeg - floor(latDeg / 30.0 + 0.5) * 30.0);
    float dl = cosLat > 0.18 ? min(a * cosLat, b) : b;
    float gw = degrees(1.0) / rad * 0.85;
    if (dl < gw && r > 1.02) col = mix(col, uGrid, (1.0 - dl / gw) * 0.22);

    // quầng vàng toả ra mặt biển quanh vùng đã chinh phục
    if (gold > 0.0) {
      float halo = 0.8 * exp(-off * 14.0) + 0.42 * exp(-off * 4.8);
      halo *= gold * (0.72 + 0.28 * pulse) * (1.0 - smoothstep(0.35, 0.6, off));
      col = mix(col, vec3(255.0, 196.0, 52.0), clamp(halo, 0.0, 0.92));
    }
  }
  float spec = 0.2;

  // ----- đất -----
  if (tl > 0.0) {
    int li = l00; float best = rr.x;
    if (rr.y < best) { best = rr.y; li = l10; }
    if (rr.z < best) { best = rr.z; li = l01; }
    if (rr.w < best) { li = l11; }
    vec4 lwgt = bw * vec4(lessThan(rr, vec4(1.0)));
    float wsum = dot(lwgt, vec4(1.0));
    float qq = wsum > 1e-6 ? dot(vec4(t00.b, t10.b, t01.b, t11.b), lwgt) / wsum : 1.0;
    float ff = clamp((uInfo[li].x - qq) / 0.04 + 0.5, 0.0, 1.0);
    float won = uInfo[li].y;
    vec3 land = mix(uBase[li], uFill[li], ff);

    float h00 = t00.a, h10 = t10.a, h01 = t01.a, h11 = t11.a;
    float elevation = dot(vec4(h00, h10, h01, h11), bw);
    float gx = (h10 - h00) * (1.0 - fy) + (h11 - h01) * fy;
    float gy = (h01 - h00) * (1.0 - fx) + (h11 - h10) * fx;
    float light = clamp(1.0 + (-1.44 * gx - 0.96 * gy) * (float(size.x) / 384.0), 0.8, 1.2);
    float highland = clamp((elevation - 0.58) * 3.2, 0.0, 1.0);
    float peak = clamp((elevation - 0.78) * 3.8, 0.0, 1.0);
    vec3 high = mix(uTerrain, vec3(255.0, 236.0, 150.0), won);

    // đồi núi gồ ghề
    float n1 = noise(w * 18.0), n2 = noise(w * 47.0 + vec3(3.0, 0.0, 0.0)), n3 = noise(w * 120.0 + vec3(0.0, 1.0, 0.0));
    float k1 = noise((w + lw * (0.6 / 18.0)) * 18.0);
    float k2 = noise((w + lw * (0.6 / 47.0)) * 47.0 + vec3(3.0, 0.0, 0.0));
    float k3 = noise((w + lw * (0.6 / 120.0)) * 120.0 + vec3(0.0, 1.0, 0.0));
    float sh = (n1 - k1) * 1.3 + (n2 - k2) * 0.8 + (n3 - k3) * 0.5;
    float bump = (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.3;
    float dsh = clamp(1.0 + sh * 0.45, 0.7, 1.3) * (1.0 + bump * 0.18);

    float inland = clamp((1.0 - rd) * 1.4, 0.0, 1.0);
    land *= light;
    land = mix(land, high, highland * 0.16 + peak * 0.12);
    // giao diện sáng: giảm tương phản gồ ghề cho đất khỏi bạc màu
    land *= mix(1.0, dsh, mix(0.55, 1.0, uDark)) * (0.88 + 0.12 * inland);
    // đất đã chinh phục tự phát sáng, nhịp thở nhẹ + vệt sáng lướt qua
    float sweep = pow(0.5 + 0.5 * sin(dot(w, vec3(7.0, 5.0, 3.0)) - uTime * 1.3), 12.0);
    land += won * vec3(34.0, 25.0, 5.0) * (0.15 + 0.75 * pulse + 0.9 * sweep);

    float ring = clamp(1.0 - (1.0 - rd) / 0.1, 0.0, 1.0);
    land = mix(land, mix(uCoast, vec3(255.0, 230.0, 135.0), won), ring * mix(0.4, 0.72, won));
    if (li == uSel) {
      land = mix(land, vec3(255.0), 0.1);
      float edge = clamp(1.0 - (1.0 - rd) / 0.06, 0.0, 1.0);
      land = mix(land, uSelColor, edge * edge * (1.0 - won));
    }
    col = mix(col, land, tl);
    spec = mix(0.2, 0.05, tl);
  }

  // ----- ánh sáng -----
  float shade = 0.78 + 0.22 * sqrt(z);
  float dl2 = dot(v, LIGHT);
  float sp = dl2 > 0.6 ? pow(dl2, 18.0) * spec * 255.0 : 0.0;
  float lit = gold * tl; // vùng vàng không bị tối ở rìa cầu
  col = col * mix(shade, 1.0, lit * 0.6) * mix(1.03, 1.16, uDark) + sp;

  // ----- mây + bóng mây (mỏng dần khi zoom gần hoặc trên đất vàng để không che nội dung) -----
  float op = mix(0.8, 0.34, smoothstep(1.0, 2.6, uZoom)) * (1.0 - 0.6 * gold) * mix(0.72, 1.0, uDark);
  col *= 1.0 - 0.3 * op * clouds(normalize(w + lw * 0.03));
  float cl = clouds(w);
  vec3 cloudColor = mix(vec3(255.0), vec3(196.0, 210.0, 242.0), uDark) * (0.72 + 0.3 * max(0.0, dl2));
  col = mix(col, cloudColor, cl * op);

  float ra = 1.0 - z;
  col += uAtmo * ra * ra * ra * mix(0.18, 0.32, uDark) * 0.6;
  col += uAtmo * pow(ra, 2.0) * 0.16;
  float alpha = clamp((1.0 - sqrt(d2)) * rad, 0.0, 1.0);
  outColor = vec4(clamp(col / 255.0, 0.0, 1.0) * alpha, alpha);
}`;

const GOLD = [214, 156, 32];

function noiseData() {
  const d = new Uint8Array(NOISE * NOISE * NOISE);
  let s = 2463534242;
  for (let i = 0; i < d.length; i++) {
    // xorshift: cố định để lần nào mở cũng ra cùng một hình
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    d[i] = s >>> 24;
  }
  return d;
}

export function createGlobeGL({ allowSoftware = false } = {}) {
  if (typeof WebGL2RenderingContext === "undefined") return null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    // GPU giả lập bằng phần mềm thì quá chậm → để bộ vẽ CPU lo
    failIfMajorPerformanceCaveat: !allowSoftware,
  });
  if (!gl) return null;

  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  const fs = shader(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("Globe shader:", gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  const loc = {};
  const U = (name) => (name in loc ? loc[name] : (loc[name] = gl.getUniformLocation(prog, name)));

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const noiseTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_3D, noiseTex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, NOISE, NOISE, NOISE, 0, gl.RED, gl.UNSIGNED_BYTE, noiseData());
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);

  const mapTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, mapTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U("uMap"), 0);
  gl.uniform1i(U("uNoise"), 1);

  let uploaded = null;
  const upload = (world) => {
    const { W, H, ratio, lab, q, terrain } = world;
    const d = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      d[i * 4] = ratio[i];
      d[i * 4 + 1] = lab[i];
      d[i * 4 + 2] = q[i];
      d[i * 4 + 3] = terrain[i];
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    uploaded = world;
  };

  const base = new Float32Array(MAX_REGIONS * 3),
    fill = new Float32Array(MAX_REGIONS * 3),
    info = new Float32Array(MAX_REGIONS * 2);

  return {
    canvas,
    // trả về false nếu không vẽ được (mất context, quá nhiều vùng)
    render({ world, M, N, pal, regions, sel = -1, zoom = 1, time = 0 }) {
      if (gl.isContextLost() || regions.length > MAX_REGIONS) return false;
      if (uploaded !== world) upload(world);
      if (canvas.width !== N) {
        canvas.width = N;
        canvas.height = N;
      }
      regions.forEach((r, i) => {
        const won = r.stars === 3;
        base.set(won ? GOLD : r.learned > 0 ? pal.explored : pal.fog, i * 3);
        fill.set(won ? GOLD : pal.fill, i * 3);
        info[i * 2] = r.learned > 0 ? r.pct : 0;
        info[i * 2 + 1] = won ? 1 : 0;
      });
      gl.viewport(0, 0, N, N);
      gl.uniformMatrix3fv(U("uM"), false, M);
      gl.uniform1f(U("uN"), N);
      gl.uniform1f(U("uZoom"), zoom);
      gl.uniform1f(U("uTime"), time);
      gl.uniform1f(U("uDark"), pal.dark ? 1 : 0);
      gl.uniform1i(U("uSel"), sel);
      gl.uniform3fv(U("uDeep"), pal.deep);
      gl.uniform3fv(U("uShallow"), pal.shallow);
      gl.uniform3fv(U("uGrid"), pal.grid);
      gl.uniform3fv(U("uCoast"), pal.coast);
      gl.uniform3fv(U("uSelColor"), pal.sel);
      gl.uniform3fv(U("uTerrain"), pal.terrain);
      gl.uniform3fv(U("uAtmo"), pal.atmo);
      gl.uniform3fv(U("uBase"), base);
      gl.uniform3fv(U("uFill"), fill);
      gl.uniform2fv(U("uInfo"), info);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
