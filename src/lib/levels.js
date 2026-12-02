import { mixKey } from "./utils";

// Mức độ của từ theo độ phổ biến (Zipf, từ thư viện wordfreq — tiếng Anh nói chung, KHÔNG riêng TOEIC).
//   Cơ bản   : z ≥ 5,0   (khoảng 900 từ: their, during, family, policy...)
//   Trung cấp: 4,4 ≤ z < 5,0
//   Nâng cao : z < 4,4   (từ hiếm hơn: agenda, negotiate, spider...)
// Lưu ý: phổ biến ≠ dễ. Từ cụ thể như "piano" hay "spider" ít gặp nhưng không khó hiểu.
export const LEVEL_CUTS = [5.0, 4.4];
export const LEVEL_LABEL = { 1: "Cơ bản", 2: "Trung cấp", 3: "Nâng cao" };
export const LEVELS = [1, 2, 3];
const Z_DEFAULT = 4.4; // từ chưa có dữ liệu: coi như mức Trung cấp

export const zOf = (w) => (typeof w?.z === "number" && Number.isFinite(w.z) ? w.z : Z_DEFAULT);
export const levelOf = (w) => {
  const z = zOf(w);
  return z >= LEVEL_CUTS[0] ? 1 : z >= LEVEL_CUTS[1] ? 2 : 3;
};

// Chủ đề TOEIC (trường `t` của từ) và mức ưu tiên (trường `p`: 1 hay gặp trong TOEIC, 2 hữu ích chung,
// 3 ít giá trị cho TOEIC). Gắn bằng `python scripts/tag_toeic.py`.
export const TOPIC_LABEL = {
  office: "Văn phòng",
  hr: "Nhân sự",
  finance: "Tài chính",
  marketing: "Marketing",
  operations: "Sản xuất & kho vận",
  travel: "Du lịch",
  service: "Dịch vụ khách hàng",
  legal: "Pháp lý & hợp đồng",
  tech: "Công nghệ",
  facilities: "Cơ sở vật chất",
  events: "Sự kiện",
  general: "Từ vựng chung TOEIC",
};
export const PRIORITY_LABEL = { 1: "TOEIC ưu tiên", 2: "Hữu ích chung", 3: "Ít gặp trong TOEIC" };
export const priorityOf = (w) => (w?.p === 1 || w?.p === 2 || w?.p === 3 ? w.p : 2);

// Thứ tự học từ mới của kho chung
export const NEW_ORDERS = {
  toeic: "Ưu tiên TOEIC (khuyên dùng)",
  common: "Phổ biến trước",
  random: "Ngẫu nhiên",
};
export const DEFAULT_NEW_ORDER = "toeic";

// "toeic": từ ưu tiên 1 (hay gặp trong đề) trước, trong đó từ TOEIC cốt lõi (src "toeic") đứng đầu; rồi ưu tiên 2,
// cuối cùng là ưu tiên 3 (từ đời thường như horse, spider). Trong cùng nhóm: phổ biến trước, trộn ổn định
// để các chủ đề xen kẽ nhau (không học 20 từ tài chính liền một mạch).
// "common": đi từ nhóm phổ biến nhất xuống, mỗi nhóm rộng 0,5 Zipf. TRONG nhóm các từ được trộn ổn định
// (cùng id luôn cùng thứ tự) để từ cùng gốc như abandon / abandoned không đứng liền nhau.
// "random": trộn ổn định toàn bộ. Không sửa mảng đầu vào.
export function orderNewWords(words, mode = DEFAULT_NEW_ORDER) {
  const band = (w) => Math.floor(zOf(w) * 2);
  const out = [...words];
  if (mode === "toeic") {
    const core = (w) => (w?.src === "toeic" ? 0 : 1);
    return out.sort(
      (a, b) =>
        priorityOf(a) - priorityOf(b) ||
        core(a) - core(b) ||
        band(b) - band(a) ||
        mixKey(a.id) - mixKey(b.id)
    );
  }
  if (mode === "random") return out.sort((a, b) => mixKey(a.id) - mixKey(b.id));
  return out.sort((a, b) => band(b) - band(a) || mixKey(a.id) - mixKey(b.id));
}
