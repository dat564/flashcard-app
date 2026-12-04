import { useEffect, useRef, useState } from "react";
import { Crown, Heart, Skull, Swords, X } from "lucide-react";
import SoundButton from "./SoundButton";
import { bossChoices } from "../lib/expedition";

const REVEAL_RIGHT = 650;
const REVEAL_WRONG = 1700;

// Trận đấu trùm: chọn đúng nghĩa để đánh trùm, chọn sai mất một mạng. Hết mạng thì thua, đấu lại.
export default function BossBattle({
  stage, // { kind, name }
  words,
  pool, // kho từ của vùng, dùng làm đáp án nhiễu
  hearts,
  speak,
  onRate, // (word, "good" | "again") — lần trả lời đầu tiên của mỗi từ
  onExit,
  onRetry,
  onWin,
}) {
  const total = words.length;
  const [queue, setQueue] = useState(words);
  const [turn, setTurn] = useState(0);
  const [lives, setLives] = useState(hearts);
  const [hp, setHp] = useState(total);
  const [combo, setCombo] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [choices, setChoices] = useState(() => (words[0] ? bossChoices(words[0], pool) : []));
  const rated = useRef(new Set());
  const timer = useRef(0);
  const cur = queue[0];
  const lost = lives <= 0;
  const won = hp <= 0;
  const final = stage.kind === "boss";
  const right = chosen != null && chosen === cur?.meaning;

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (cur && !lost) speak?.(cur.word);
  }, [turn]); // eslint-disable-line react-hooks/exhaustive-deps

  function answer(meaning) {
    if (chosen != null || !cur || lost || won) return;
    const ok = meaning === cur.meaning;
    setChosen(meaning);
    if (!rated.current.has(cur.id)) {
      rated.current.add(cur.id);
      onRate?.(cur, ok ? "good" : "again");
    }
    if (ok) {
      setHp((v) => v - 1);
      setCombo((v) => v + 1);
    } else {
      setLives((v) => v - 1);
      setCombo(0);
    }
    timer.current = setTimeout(() => {
      const [head, ...rest] = queue;
      const next = ok ? rest : [...rest.slice(0, 3), head, ...rest.slice(3)];
      setQueue(next);
      setChoices(next[0] ? bossChoices(next[0], pool) : []);
      setChosen(null);
      setTurn((v) => v + 1);
    }, ok ? REVEAL_RIGHT : REVEAL_WRONG);
  }

  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (e.key === "Escape") onExit();
    const i = ["1", "2", "3", "4"].indexOf(e.key);
    if (i >= 0 && choices[i] != null) answer(choices[i]);
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const ended = (won || lost) && chosen == null;
  const Face = final ? Crown : Skull;

  return (
    <div className="exp-session-wrap">
      <section
        className={`boss-battle${final ? " final" : ""}`}
        role="dialog"
        aria-label={`Đấu trùm: ${stage.name}`}
      >
        <header className="boss-head">
          <div className="boss-lives" role="img" aria-label={`Còn ${Math.max(0, lives)} mạng`}>
            {Array.from({ length: hearts }, (_, i) => (
              <Heart key={i} size={19} className={i < lives ? "on" : ""} aria-hidden="true" />
            ))}
          </div>
          <button className="icon-btn sm" onClick={onExit} aria-label="Thoát">
            <X size={16} />
          </button>
        </header>

        <div className={`boss-foe${chosen != null ? (right ? " hit" : " attack") : ""}${won ? " down" : ""}`}>
          <span className="boss-avatar">
            <Face size={42} aria-hidden="true" />
          </span>
          <small>{final ? "TRÙM CUỐI" : "TRÙM CANH CỬA"}</small>
          <h3>{stage.name}</h3>
          <div
            className="boss-hp"
            role="progressbar"
            aria-label="Máu của trùm"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={hp}
          >
            <i style={{ width: `${(hp / total) * 100}%` }} />
          </div>
          <span className="boss-hp-text">
            {hp} / {total} máu{combo > 1 ? ` · Combo ×${combo}` : ""}
          </span>
        </div>

        {ended ? (
          <div className="boss-end" role="status">
            <h4>{won ? "Bạn đã hạ trùm!" : "Bạn đã gục ngã"}</h4>
            <p>
              {won
                ? `Còn lại ${lives}/${hearts} mạng.`
                : `Trùm còn ${hp} máu. Các từ trả lời sai đã được xếp lịch ôn lại.`}
            </p>
            {won ? (
              <button className="primary" onClick={onWin}>
                <Swords size={16} /> Nhận chiến thắng
              </button>
            ) : (
              <>
                <button className="primary" onClick={onRetry}>
                  <Swords size={16} /> Đấu lại
                </button>
                <button className="secondary" onClick={onExit}>
                  Về bản đồ
                </button>
              </>
            )}
          </div>
        ) : (
          cur && (
            <>
              <div className="boss-question">
                <strong>{cur.word}</strong>
                <SoundButton onPlay={() => speak?.(cur.word)} />
              </div>
              <div className="boss-choices">
                {choices.map((m, i) => (
                  <button
                    key={m}
                    className={
                      chosen == null ? "" : m === cur.meaning ? "right" : m === chosen ? "wrong" : "dim"
                    }
                    disabled={chosen != null}
                    onClick={() => answer(m)}
                  >
                    <b>{i + 1}</b>
                    <span>{m}</span>
                  </button>
                ))}
              </div>
            </>
          )
        )}
      </section>
    </div>
  );
}
