// Luật chơi chế độ Thám hiểm: mỗi vùng có số chặng tùy theo lượng từ, xen chặng trùm nhỏ và kết thúc bằng trùm cuối.
const WORDS_PER_STOP = 22;
const MIN_STOPS = 3;
const MAX_STOPS = 12;
const MINI_EVERY = 4; // cứ 4 chặng thường có một trùm canh cửa
const LEGACY_STOPS = 5; // bản cũ: vùng nào cũng 5 chặng

export const BOSS_RULES = {
  mini: { questions: 12, hearts: 3 },
  boss: { questions: 20, hearts: 5 },
};

const STOP_NAMES = {
  office: ["Sảnh tiếp đón", "Khu làm việc", "Phòng họp", "Văn phòng quản lý", "Trụ sở chính"],
  finance: ["Quầy giao dịch", "Phòng kế toán", "Kho hồ sơ", "Trung tâm ngân quỹ", "Sở giao dịch"],
  marketing: ["Phòng ý tưởng", "Xưởng sáng tạo", "Khu chiến dịch", "Trạm truyền thông", "Tháp thương hiệu"],
  operations: ["Cổng nhà máy", "Dây chuyền", "Kho vận", "Trạm kiểm định", "Trung tâm điều phối"],
  hr: ["Quầy tuyển dụng", "Phòng phỏng vấn", "Trung tâm đào tạo", "Khu nhân sự", "Văn phòng điều hành"],
  travel: ["Nhà ga", "Sân bay", "Quầy khách sạn", "Trạm hướng dẫn", "Điểm đến"],
  service: ["Quầy hỗ trợ", "Trung tâm chăm sóc", "Trạm tiếp nhận", "Khu giải quyết", "Trung tâm dịch vụ"],
  legal: ["Quầy tiếp nhận", "Phòng hợp đồng", "Kho hồ sơ", "Tòa nhà pháp lý", "Phòng công chứng"],
  tech: ["Trạm dữ liệu", "Phòng máy chủ", "Phòng nghiên cứu", "Khu thử nghiệm", "Tháp công nghệ"],
  facilities: ["Cổng cơ sở", "Khu bảo trì", "Trạm an ninh", "Phòng thiết bị", "Trung tâm vận hành"],
  events: ["Cổng sự kiện", "Quầy đăng ký", "Hậu trường", "Sân khấu", "Trung tâm triển lãm"],
  general: ["Trại xuất phát", "Thung lũng từ mới", "Đèo thử thách", "Hồ ghi nhớ", "Đích thám hiểm"],
};

const BOSS_NAMES = {
  office: "Sếp Deadline",
  finance: "Rồng Ngân Khố",
  marketing: "Phù Thủy Quảng Cáo",
  operations: "Người Máy Nổi Loạn",
  hr: "Giám Khảo Sắt Đá",
  travel: "Chúa Tể Hoãn Chuyến",
  service: "Khách Hàng Khó Tính",
  legal: "Quan Tòa Điều Khoản",
  tech: "Virus Khổng Lồ",
  facilities: "Golem Bê Tông",
  events: "Bóng Ma Sân Khấu",
  general: "Vua Từ Vựng",
};

export const normalStopCount = (wordCount) =>
  Math.min(MAX_STOPS, Math.max(MIN_STOPS, Math.round(wordCount / WORDS_PER_STOP)));

// Danh sách chặng theo thứ tự đi. kind: "stop" (học flashcard) | "mini" | "boss" (đấu trùm).
// covers: chỉ số các nhóm từ mà chặng đó dùng.
export function stagesFor(code, wordCount) {
  const n = normalStopCount(wordCount);
  const names = STOP_NAMES[code] || STOP_NAMES.general;
  const stages = [];
  let since = [];
  let minis = 0;
  for (let i = 0; i < n; i++) {
    const round = Math.floor(i / names.length);
    stages.push({
      id: `s${i}`,
      kind: "stop",
      name: names[i % names.length] + (round ? ` ${round + 1}` : ""),
      covers: [i],
    });
    since.push(i);
    if ((i + 1) % MINI_EVERY === 0 && n - (i + 1) >= 2) {
      stages.push({ id: `m${minis}`, kind: "mini", name: `Lính canh ${minis + 1}`, covers: since });
      minis++;
      since = [];
    }
  }
  stages.push({
    id: "boss",
    kind: "boss",
    name: BOSS_NAMES[code] || BOSS_NAMES.general,
    covers: Array.from({ length: n }, (_, i) => i),
  });
  return stages;
}

// Chỉ số các chặng đã qua. Vùng đã chinh phục giữ nguyên; tiến độ kiểu cũ (5 chặng) được quy đổi theo tỉ lệ.
export function completedStages(expedition, code, stages) {
  if (expedition?.conqueredRegions?.[code]) return stages.map((_, i) => i);
  let ids = expedition?.completedStages?.[code];
  if (!Array.isArray(ids)) {
    const old = expedition?.completedLocations?.[code];
    if (!Array.isArray(old)) return [];
    const n = stages.filter((s) => s.kind === "stop").length;
    const k = Math.floor((Math.min(old.length, LEGACY_STOPS) / LEGACY_STOPS) * n);
    ids = Array.from({ length: k }, (_, i) => `s${i}`);
  }
  return stages.flatMap((s, i) => (ids.includes(s.id) ? [i] : []));
}

// Chọn từ cho trận đấu trùm: ưu tiên từ hay quên / nhớ yếu, có pha ngẫu nhiên để mỗi lần đấu một khác.
export function bossWords(pool, cards, count, random = Math.random) {
  const score = (w) => {
    const c = cards?.[w.id];
    const weak = c ? Math.min(3, c.lapses || 0) + 3 / (1 + (c.stability || 0)) : 2;
    return weak + random() * 3;
  };
  return pool
    .map((w) => [score(w), w])
    .sort((a, b) => b[0] - a[0])
    .slice(0, count)
    .map(([, w]) => [random(), w])
    .sort((a, b) => a[0] - b[0])
    .map(([, w]) => w);
}

// 4 đáp án nghĩa tiếng Việt, không trùng nhau
export function bossChoices(word, pool, random = Math.random) {
  const others = [...new Set(pool.map((w) => w.meaning))].filter((m) => m !== word.meaning);
  const picked = [word.meaning];
  while (picked.length < 4 && others.length)
    picked.push(others.splice(Math.floor(random() * others.length), 1)[0]);
  return picked
    .map((m) => [random(), m])
    .sort((a, b) => a[0] - b[0])
    .map(([, m]) => m);
}
