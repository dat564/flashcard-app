import { useEffect, useRef, useState } from "react";
import { freshProgress, loadProgress, onDataReplaced, saveProgress } from "../lib/storage";

// State tiến độ + lưu qua lib/storage.js (tài khoản hoặc localStorage).
// Mỗi lần chấm thẻ chỉ ghi thẻ thay đổi nên có thể lưu gần như ngay (trễ 300 ms để gộp các thay đổi liên tiếp).
export function useProgress() {
  const [progress, setProgress] = useState(loadProgress);
  const ref = useRef(progress);
  const saved = useRef(progress); // bản đã đưa cho saveProgress gần nhất
  const save = (p) => {
    saved.current = p;
    saveProgress(p);
  };

  useEffect(() => {
    ref.current = progress;
    const t = setTimeout(() => save(ref.current), 300);
    return () => clearTimeout(t);
  }, [progress]);

  // Mở app từ bản trên máy, rồi bản gộp với máy chủ về: thay state, nhưng không làm mất
  // lượt chấm vừa xảy ra trong 300 ms chưa kịp lưu (thẻ mới hơn thắng, meta đang sửa giữ nguyên).
  useEffect(
    () =>
      onDataReplaced((next) =>
        setProgress((prev) => {
          const cards = { ...next.cards };
          for (const [id, c] of Object.entries(prev.cards || {}))
            if ((Number(c?.lastReviewed) || 0) > (Number(cards[id]?.lastReviewed) || 0)) cards[id] = c;
          const { cards: _ignored, ...prevMeta } = prev;
          const dirty = prev !== saved.current;
          return { ...freshProgress(), ...next, ...(dirty ? prevMeta : {}), cards };
        })
      ),
    []
  );

  // Lưu ngay khi ẩn tab / đóng trang
  useEffect(() => {
    const flush = () => save(ref.current);
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  return [progress, setProgress];
}
