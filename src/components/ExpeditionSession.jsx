import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import FlashCard from "./study/FlashCard";
import { useSwipe } from "../hooks/useSwipe";

// Phiên flashcard của một chặng: giao diện và cử chỉ giống tab Học
export default function ExpeditionSession({
  title,
  words,
  speak,
  onRate, // (word, "good" | "again") — gọi một lần cho mỗi từ, ở lần chấm đầu tiên
  onExit,
  onComplete,
}) {
  const total = words.length;
  const [queue, setQueue] = useState(words);
  const [step, setStep] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const rated = useRef(new Set());
  const cur = queue[0];

  const swipe = useSwipe({
    index: step,
    session: queue,
    onTap: () => setFlipped((v) => !v),
    onDecide: (r) => commit(r),
  });

  function advance(r) {
    const [head, ...rest] = queue;
    // chỉ lần chấm đầu tiên của từ được ghi vào lịch ôn
    if (!rated.current.has(head.id)) {
      rated.current.add(head.id);
      onRate?.(head, r);
    }
    if (r === "good") {
      if (!rest.length) return onComplete();
      setQueue(rest);
      setDone((d) => d + 1);
    } else {
      const at = Math.min(rest.length, 3); // hỏi lại sau tối đa 3 thẻ
      setQueue([...rest.slice(0, at), head, ...rest.slice(at)]);
    }
    setStep((s) => s + 1);
    setFlipped(false);
  }
  function commit(r) {
    if (swipe.leavingRef.current || !cur) return;
    swipe.flyOut(r);
    setTimeout(() => advance(r), 240);
  }

  useEffect(() => {
    if (cur) speak?.(cur.word);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      setFlipped((v) => !v);
    } else if (e.key === "ArrowLeft" || e.key === "1") commit("again");
    else if (e.key === "ArrowRight" || e.key === "2") commit("good");
    else if (e.key === "Escape") onExit();
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (!cur) return null;
  const cards = [
    queue[1] && { w: queue[1], i: step + 1 },
    { w: cur, i: step },
  ].filter(Boolean);

  return (
    <div className="exp-session-wrap">
      <section className="study">
        <div className="session-bar">
          <div className="track">
            <i style={{ width: `${(done / total) * 100}%` }} />
          </div>
          <span className="count">
            {done} / {total}
          </span>
          <button className="icon-btn sm" onClick={onExit} aria-label="Thoát">
            <X size={16} />
          </button>
        </div>

        <div className="stage" ref={swipe.stageRef}>
          {cards.map(({ w, i }) => {
            const top = i === step;
            return (
              <div
                key={`${w.id}-${i}`}
                className={`swipe ${top ? "top" : "behind"}`}
                ref={top ? swipe.swipeRef : null}
                {...(top ? swipe.handlers : {})}
              >
                <FlashCard
                  word={w}
                  flipped={top && flipped}
                  enVi
                  badge="new"
                  label={title}
                  speak={speak}
                />
              </div>
            );
          })}
          <div className="glow no" aria-hidden />
          <div className="glow yes" aria-hidden />
          <div className="mark no" aria-hidden>
            <X size={34} strokeWidth={3} />
            <span>CHƯA NHỚ</span>
          </div>
          <div className="mark yes" aria-hidden>
            <Check size={34} strokeWidth={3} />
            <span>ĐÃ NHỚ</span>
          </div>
        </div>

        <div className="actions">
          <div className="rating">
            <button className="rate again" onClick={() => commit("again")}>
              <b>
                <X size={18} /> Chưa nhớ
              </b>
              <small>← Hỏi lại sau vài thẻ</small>
            </button>
            <button className="rate good" onClick={() => commit("good")}>
              <b>
                <Check size={18} /> Đã nhớ
              </b>
              <small>Qua thẻ →</small>
            </button>
          </div>
        </div>
        <p className="gesture-hint">
          Vuốt thẻ sang <b className="g">phải = đã nhớ</b> · sang{" "}
          <b className="r">trái = chưa nhớ</b>
          <span className="kb-hint"> · Space để lật</span>
        </p>
      </section>
    </div>
  );
}
