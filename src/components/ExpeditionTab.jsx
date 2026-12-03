import { useMemo, useState } from "react";
import {
  Check,
  Compass,
  Flag,
  Map as MapIcon,
  RotateCcw,
  ShieldCheck,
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

const STOP_NAMES = {
  office: [
    "Sảnh tiếp đón",
    "Khu làm việc",
    "Phòng họp",
    "Văn phòng quản lý",
    "Trụ sở chính",
  ],
  finance: [
    "Quầy giao dịch",
    "Phòng kế toán",
    "Kho hồ sơ",
    "Trung tâm ngân quỹ",
    "Sở giao dịch",
  ],
  marketing: [
    "Phòng ý tưởng",
    "Xưởng sáng tạo",
    "Khu chiến dịch",
    "Trạm truyền thông",
    "Tháp thương hiệu",
  ],
  operations: [
    "Cổng nhà máy",
    "Dây chuyền",
    "Kho vận",
    "Trạm kiểm định",
    "Trung tâm điều phối",
  ],
  hr: [
    "Quầy tuyển dụng",
    "Phòng phỏng vấn",
    "Trung tâm đào tạo",
    "Khu nhân sự",
    "Văn phòng điều hành",
  ],
  travel: ["Nhà ga", "Sân bay", "Quầy khách sạn", "Trạm hướng dẫn", "Điểm đến"],
  service: [
    "Quầy hỗ trợ",
    "Trung tâm chăm sóc",
    "Trạm tiếp nhận",
    "Khu giải quyết",
    "Trung tâm dịch vụ",
  ],
  legal: [
    "Quầy tiếp nhận",
    "Phòng hợp đồng",
    "Kho hồ sơ",
    "Tòa nhà pháp lý",
    "Phòng công chứng",
  ],
  tech: [
    "Trạm dữ liệu",
    "Phòng máy chủ",
    "Phòng nghiên cứu",
    "Khu thử nghiệm",
    "Tháp công nghệ",
  ],
  facilities: [
    "Cổng cơ sở",
    "Khu bảo trì",
    "Trạm an ninh",
    "Phòng thiết bị",
    "Trung tâm vận hành",
  ],
  events: [
    "Cổng sự kiện",
    "Quầy đăng ký",
    "Hậu trường",
    "Sân khấu",
    "Trung tâm triển lãm",
  ],
  general: [
    "Trại xuất phát",
    "Thung lũng từ mới",
    "Đèo thử thách",
    "Hồ ghi nhớ",
    "Đích thám hiểm",
  ],
};
const FALLBACK_PROGRESS = { conqueredRegions: {}, completedLocations: {} };

export default function ExpeditionTab({ progress, setProgress, speak }) {
  const expedition = progress.expedition || FALLBACK_PROGRESS;
  const [region, setRegion] = useState(null);
  const [popup, setPopup] = useState(null); // { j, x, y }
  const [session, setSession] = useState(null); // chỉ số chặng đang học
  const [celebrate, setCelebrate] = useState(null); // { label, total }

  const regionWords = useMemo(
    () => words.filter((w) => w?.t === region?.code && w?.word && w?.meaning),
    [region]
  );
  const stopNames = STOP_NAMES[region?.code] || STOP_NAMES.general;

  // Chia ĐỀU toàn bộ từ của vùng cho các chặng: xếp theo mức ưu tiên rồi chia vòng tròn,
  // nên chặng nào cũng có đủ từ quan trọng lẫn từ ít gặp; trong chặng trộn ổn định để
  // các từ cùng gốc (abandon / abandoned...) không đứng liền nhau → nhớ lâu hơn.
  const stopWords = useMemo(() => {
    const n = stopNames.length;
    const buckets = Array.from({ length: n }, () => []);
    if (!regionWords.length) return buckets;
    const sorted = [...regionWords].sort(
      (a, b) => priorityOf(a) - priorityOf(b) || mixKey(a.id) - mixKey(b.id)
    );
    sorted.forEach((w, i) => buckets[i % n].push(w));
    buckets.forEach((b, i) => {
      if (!b.length) b.push(sorted[i % sorted.length]); // vùng quá ít từ
      b.sort((a, c) => mixKey(a.id) - mixKey(c.id));
    });
    return buckets;
  }, [regionWords, stopNames]);

  const stored = region ? expedition.completedLocations?.[region.code] : null;
  const completedStops = Array.isArray(stored)
    ? stored
    : region && expedition.conqueredRegions?.[region.code]
    ? stopNames.map((_, i) => i)
    : [];
  const current = (() => {
    const i = stopNames.findIndex((_, k) => !completedStops.includes(k));
    return i < 0 ? stopNames.length : i;
  })();

  const wordsOfStop = (j) => stopWords[j] || [];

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

  const finishStop = () => {
    const j = session;
    const nextStops = [...new Set([...completedStops, j])].sort(
      (a, b) => a - b
    );
    const justConquered =
      nextStops.length === stopNames.length &&
      !expedition.conqueredRegions?.[region.code];
    setProgress((p) => {
      const old = p.expedition || FALLBACK_PROGRESS;
      const completedLocations = {
        ...(old.completedLocations || {}),
        [region.code]: nextStops,
      };
      const conqueredRegions = { ...(old.conqueredRegions || {}) };
      if (
        nextStops.length === stopNames.length &&
        !conqueredRegions[region.code]
      )
        conqueredRegions[region.code] = { conqueredAt: Date.now() };
      return {
        ...p,
        expedition: { ...old, completedLocations, conqueredRegions },
      };
    });
    if (justConquered)
      setCelebrate({ label: region.label, total: regionWords.length });
    setSession(null);
  };

  const popupEl =
    region && popup ? (
      <div
        className={`exp-popup ${popup.y < 0.4 ? "below" : "above"}`}
        style={{
          left: `${Math.min(80, Math.max(20, popup.x * 100))}%`,
          top: `${popup.y * 100}%`,
        }}
        role="dialog"
        aria-label={stopNames[popup.j]}
      >
        <button
          className="icon-btn sm exp-popup-close"
          onClick={() => setPopup(null)}
          aria-label="Đóng"
        >
          <X size={14} />
        </button>
        <small>
          CHẶNG {popup.j + 1}/{stopNames.length}
        </small>
        <h4>{stopNames[popup.j]}</h4>
        {completedStops.includes(popup.j) ? (
          <>
            <p>
              <Check size={13} style={{ verticalAlign: -2 }} /> Bạn đã vượt qua
              chặng này ({wordsOfStop(popup.j).length} từ).
            </p>
            <button
              className="secondary"
              onClick={() => {
                setSession(popup.j);
                setPopup(null);
              }}
            >
              <RotateCcw size={15} /> Ôn lại chặng này
            </button>
          </>
        ) : popup.j === current ? (
          <>
            <p>
              Nhớ đúng {wordsOfStop(popup.j).length} từ của chặng để qua. Từ
              quên sẽ được hỏi lại ngay trong phiên và xếp lịch ôn sau.
            </p>
            <button
              className="primary"
              disabled={!wordsOfStop(popup.j).length}
              onClick={() => {
                setSession(popup.j);
                setPopup(null);
              }}
            >
              <Target size={16} /> Bắt đầu chinh phục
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
            completedLocations={expedition.completedLocations || {}}
            route={
              region
                ? {
                    completed: completedStops,
                    current,
                    selected: popup?.j,
                    names: stopNames,
                  }
                : null
            }
            onStopClick={onStopClick}
            stageOverlay={popupEl}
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
        <ShieldCheck size={14} /> Vượt đủ 5 chặng để ghi dấu chinh phục vùng đất
        trên địa cầu. Từ học ở đây được tính vào lịch ôn.
      </p>

      {session != null && (
        <ExpeditionSession
          key={`${region.code}-${session}`}
          title={stopNames[session]}
          words={wordsOfStop(session)}
          speak={speak}
          onRate={rateWord}
          onExit={() => setSession(null)}
          onComplete={finishStop}
        />
      )}
    </section>
  );
}
