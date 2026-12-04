import { useMemo, useState } from "react";
import {
  Check,
  Compass,
  Flag,
  Map as MapIcon,
  RotateCcw,
  ShieldCheck,
  Swords,
  Target,
  X,
} from "lucide-react";
import { words } from "../lib/words";
import { dueAt, nextSchedule } from "../lib/srs";
import { logReview } from "../lib/storage";
import { priorityOf } from "../lib/levels";
import { mixKey, todayKey } from "../lib/utils";
import ConquestMap from "./stats/ConquestMap";
import ExpeditionSession from "./ExpeditionSession";
import BossBattle from "./BossBattle";
import { BOSS_RULES, bossWords, completedStages, stagesFor } from "../lib/expedition";

const FALLBACK_PROGRESS = { conqueredRegions: {}, completedLocations: {} };

export default function ExpeditionTab({ progress, setProgress, speak }) {
  const expedition = progress.expedition || FALLBACK_PROGRESS;
  const [region, setRegion] = useState(null);
  const [popup, setPopup] = useState(null); // { j, x, y }
  const [session, setSession] = useState(null); // { j, words, attempt } của chặng đang chơi
  const [celebrate, setCelebrate] = useState(null); // { label, total }

  const regionWords = useMemo(
    () => words.filter((w) => region && w?.t === region.code && w?.word && w?.meaning),
    [region]
  );
  const stages = useMemo(
    () => (region ? stagesFor(region.code, regionWords.length) : []),
    [region, regionWords]
  );

  // Chia ĐỀU toàn bộ từ của vùng cho các chặng: xếp theo mức ưu tiên rồi chia vòng tròn,
  // nên chặng nào cũng có đủ từ quan trọng lẫn từ ít gặp; trong chặng trộn ổn định để
  // các từ cùng gốc (abandon / abandoned...) không đứng liền nhau → nhớ lâu hơn.
  const stopWords = useMemo(() => {
    const n = stages.filter((s) => s.kind === "stop").length;
    const buckets = Array.from({ length: n }, () => []);
    if (!n || !regionWords.length) return buckets;
    const sorted = [...regionWords].sort(
      (a, b) => priorityOf(a) - priorityOf(b) || mixKey(a.id) - mixKey(b.id)
    );
    sorted.forEach((w, i) => buckets[i % n].push(w));
    buckets.forEach((b, i) => {
      if (!b.length) b.push(sorted[i % sorted.length]); // vùng quá ít từ
      b.sort((a, c) => mixKey(a.id) - mixKey(c.id));
    });
    return buckets;
  }, [regionWords, stages]);

  const done = region ? completedStages(expedition, region.code, stages) : [];
  const current = (() => {
    const i = stages.findIndex((_, k) => !done.includes(k));
    return i < 0 ? stages.length : i;
  })();

  // Tiến độ từng vùng (0..1) để đất sáng dần trên địa cầu
  const regionProgress = useMemo(() => {
    const counts = {};
    words.forEach((w) => {
      if (w?.t && w.word && w.meaning) counts[w.t] = (counts[w.t] || 0) + 1;
    });
    return Object.fromEntries(
      Object.entries(counts).map(([code, count]) => {
        const list = stagesFor(code, count);
        return [code, completedStages(expedition, code, list).length / list.length];
      })
    );
  }, [expedition]);

  const wordsOfStage = (j) =>
    (stages[j]?.covers || []).flatMap((i) => stopWords[i] || []);
  const questionCount = (j) =>
    Math.min(BOSS_RULES[stages[j].kind].questions, wordsOfStage(j).length);

  const startStage = (j) => {
    const pool = wordsOfStage(j);
    const list =
      stages[j].kind === "stop" ? pool : bossWords(pool, progress.cards, questionCount(j));
    setSession((old) => ({ j, words: list, attempt: (old?.attempt || 0) + 1 }));
    setPopup(null);
  };

  const onStopClick = (j, pos) => setPopup(j == null ? null : { j, ...pos });

  // Mỗi từ chấm lần ĐẦU trong phiên thám hiểm được xếp lịch ôn FSRS (như tab Học),
  // nên từ học ở đây sẽ được nhắc ôn đúng lúc và bản đồ chinh phục cập nhật theo.
  const rateWord = (w, r) => {
    const now = Date.now();
    const again = r === "again";
    const today = todayKey();
    const old = progress.cards?.[w.id];
    const skip = !!old && !again && dueAt(old) > now; // chưa đến hạn mà nhớ: không đổi lịch
    const scheduled = skip ? null : nextSchedule(old, again ? "again" : "good");
    if (scheduled)
      logReview({ c: w.id, t: now, g: again ? 1 : 3, n: old ? 0 : 1 });
    setProgress((p) => {
      const st = { ...(p.stats || {}) };
      const day = {
        ...(st[today] || { reviewed: 0, correct: 0, newLearned: 0 }),
      };
      if (!scheduled) {
        day.practiced = (day.practiced || 0) + 1;
        st[today] = day;
        return { ...p, stats: st };
      }
      day.reviewed += 1;
      if (!again) day.correct += 1;
      if (!old && typeof w.id === "number") day.newLearned += 1;
      st[today] = day;
      return {
        ...p,
        cards: {
          ...(p.cards || {}),
          [w.id]: { ...scheduled, lastReviewed: now },
        },
        stats: st,
      };
    });
  };

  const finishStage = () => {
    const j = session.j;
    const next = [...new Set([...done, j])];
    const justConquered =
      next.length === stages.length && !expedition.conqueredRegions?.[region.code];
    setProgress((p) => {
      const old = p.expedition || FALLBACK_PROGRESS;
      const completed = {
        ...(old.completedStages || {}),
        [region.code]: next.sort((a, b) => a - b).map((i) => stages[i].id),
      };
      const conqueredRegions = { ...(old.conqueredRegions || {}) };
      if (next.length === stages.length && !conqueredRegions[region.code])
        conqueredRegions[region.code] = { conqueredAt: Date.now() };
      return {
        ...p,
        expedition: { ...old, completedStages: completed, conqueredRegions },
      };
    });
    if (justConquered)
      setCelebrate({ label: region.label, total: regionWords.length });
    setSession(null);
  };

  const stage = region && popup ? stages[popup.j] : null;
  const isBoss = !!stage && stage.kind !== "stop";
  const popupEl =
    stage ? (
      <div
        className={`exp-popup ${popup.y < 0.4 ? "below" : "above"}${isBoss ? " boss" : ""}`}
        style={{
          left: `${Math.min(80, Math.max(20, popup.x * 100))}%`,
          top: `${popup.y * 100}%`,
        }}
        role="dialog"
        aria-label={stage.name}
      >
        <button
          className="icon-btn sm exp-popup-close"
          onClick={() => setPopup(null)}
          aria-label="Đóng"
        >
          <X size={14} />
        </button>
        <small>
          {stage.kind === "boss"
            ? "TRÙM CUỐI"
            : stage.kind === "mini"
            ? "TRÙM CANH CỬA"
            : "CHẶNG"}{" "}
          {popup.j + 1}/{stages.length}
        </small>
        <h4>{stage.name}</h4>
        {done.includes(popup.j) ? (
          <>
            <p>
              <Check size={13} style={{ verticalAlign: -2 }} />{" "}
              {isBoss
                ? "Bạn đã hạ trùm này."
                : `Bạn đã vượt qua chặng này (${wordsOfStage(popup.j).length} từ).`}
            </p>
            <button className="secondary" onClick={() => startStage(popup.j)}>
              <RotateCcw size={15} /> {isBoss ? "Đấu lại" : "Ôn lại chặng này"}
            </button>
          </>
        ) : popup.j === current ? (
          <>
            <p>
              {isBoss
                ? `${questionCount(popup.j)} câu chọn nghĩa, bạn có ${BOSS_RULES[stage.kind].hearts} mạng. Sai một câu mất một mạng.`
                : `Nhớ đúng ${wordsOfStage(popup.j).length} từ của chặng để qua. Từ quên sẽ được hỏi lại ngay trong phiên và xếp lịch ôn sau.`}
            </p>
            <button
              className="primary"
              disabled={!wordsOfStage(popup.j).length}
              onClick={() => startStage(popup.j)}
            >
              {isBoss ? <Swords size={16} /> : <Target size={16} />}{" "}
              {isBoss ? "Khiêu chiến" : "Bắt đầu chinh phục"}
            </button>
          </>
        ) : (
          <p>Hãy hoàn thành chặng trước đó để mở chặng này.</p>
        )}
      </div>
    ) : null;

  return (
    <section className="expedition-page">
      <header className="expedition-page-heading">
        <span className="expedition-page-mark">
          <Compass size={27} strokeWidth={1.8} />
        </span>
        <div>
          <p>CHẾ ĐỘ PHIÊU LƯU</p>
          <h1>Đoàn thám hiểm</h1>
          <span>Chọn một vùng đất, vượt từng chặng và chinh phục cả miền.</span>
        </div>
        <div className="expedition-total">
          <Flag size={16} />{" "}
          {Object.keys(expedition.conqueredRegions || {}).length} vùng đã chinh
          phục
        </div>
      </header>

      <div className="expedition-game-layout">
        <div className="expedition-world-card">
          <div className="expedition-world-heading">
            <div>
              <small>BẢN ĐỒ HÀNH TRÌNH</small>
              <h2>
                {region
                  ? `Khám phá ${region.label}`
                  : "Chọn vùng đất để bắt đầu"}
              </h2>
            </div>
            {region && (
              <button
                className="expedition-back-button"
                onClick={() => {
                  setRegion(null);
                  setPopup(null);
                  setCelebrate(null);
                }}
              >
                <MapIcon size={15} /> Toàn cảnh
              </button>
            )}
          </div>
          <ConquestMap
            data={{ isMain: true, deck: words }}
            cards={progress.cards || {}}
            expeditionMode
            showExpeditionRoute={!!region}
            onRegionSelect={(picked) => {
              setRegion(picked);
              setPopup(null);
              setCelebrate(null);
            }}
            conqueredRegions={expedition.conqueredRegions || {}}
            regionProgress={regionProgress}
            route={
              region
                ? {
                    completed: done,
                    current,
                    selected: popup?.j,
                    names: stages.map((s) => s.name),
                    kinds: stages.map((s) => s.kind),
                  }
                : null
            }
            onStopClick={onStopClick}
            stageOverlay={popupEl}
            paused={!!session}
          />
        </div>
      </div>

      {celebrate && (
        <div
          className="expedition-result win"
          role="status"
          style={{ maxWidth: 560, margin: "16px auto 0" }}
        >
          <span className="expedition-result-icon">🏆</span>
          <h3>Đã chinh phục vùng {celebrate.label}!</h3>
          <p>
            Bạn đã nhớ đủ {celebrate.total} từ của vùng này. Các từ đã được xếp
            lịch ôn lại (FSRS) để nhớ lâu, và vùng đất đã sáng lên trên địa cầu.
          </p>
          <button className="secondary" onClick={() => setCelebrate(null)}>
            Tiếp tục thám hiểm
          </button>
        </div>
      )}

      <p className="expedition-footer-note">
        <ShieldCheck size={14} /> Vùng càng nhiều từ càng nhiều chặng. Hạ trùm cuối để
        chinh phục vùng đất. Từ học ở đây được tính vào lịch ôn.
      </p>

      {session &&
        (stages[session.j].kind === "stop" ? (
          <ExpeditionSession
            key={`${region.code}-${session.attempt}`}
            title={stages[session.j].name}
            words={session.words}
            speak={speak}
            onRate={rateWord}
            onExit={() => setSession(null)}
            onComplete={finishStage}
          />
        ) : (
          <BossBattle
            key={`${region.code}-${session.attempt}`}
            stage={stages[session.j]}
            words={session.words}
            pool={regionWords}
            hearts={BOSS_RULES[stages[session.j].kind].hearts}
            speak={speak}
            onRate={rateWord}
            onExit={() => setSession(null)}
            onRetry={() => startStage(session.j)}
            onWin={finishStage}
          />
        ))}
    </section>
  );
}
