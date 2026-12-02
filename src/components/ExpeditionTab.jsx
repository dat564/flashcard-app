import { useMemo, useState } from "react";
import {
  Check, CheckCircle2, Compass, Flag, Map, MapPin,
  ShieldCheck, Target, Tent, Volume2, RotateCw,
} from "lucide-react";
import { words } from "../lib/words";
import ConquestMap from "./stats/ConquestMap";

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
const FALLBACK_PROGRESS = { conqueredRegions: {}, completedLocations: {} };

export default function ExpeditionTab({ progress, setProgress, speak }) {
  const expedition = progress.expedition || FALLBACK_PROGRESS;
  const [region, setRegion] = useState(null);
  const [startedRegion, setStartedRegion] = useState(null);
  const [activeStop, setActiveStop] = useState(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const regionWords = useMemo(() => words.filter((word) => word?.t === region?.code && word?.word && word?.meaning), [region]);
  const stopNames = STOP_NAMES[region?.code] || STOP_NAMES.general;
  const storedStops = region ? expedition.completedLocations?.[region.code] : null;
  const completedStops = Array.isArray(storedStops) ? storedStops : (region && expedition.conqueredRegions?.[region.code] ? stopNames.map((_, i) => i) : []);
  const conquered = !!region && completedStops.length >= stopNames.length;
  const started = !!region && startedRegion === region.code;
  const selectedStop = activeStop ?? stopNames.findIndex((_, i) => !completedStops.includes(i));
  const stopWords = useMemo(() => {
    if (!region || selectedStop == null || selectedStop < 0) return [];
    const offset = (selectedStop * 7) % Math.max(1, regionWords.length);
    return Array.from({ length: Math.min(5, regionWords.length) }, (_, i) => regionWords[(offset + i) % regionWords.length]).filter(Boolean);
  }, [region, regionWords, selectedStop]);
  const card = stopWords[cardIndex];
  const startStop = (index) => { if (completedStops.includes(index)) return; setActiveStop(index); setCardIndex(0); setShowAnswer(false); };
  const rateCard = (remembered) => {
    if (!card) return;
    if (!remembered) { setCardIndex(0); setShowAnswer(false); return; }
    if (cardIndex + 1 < stopWords.length) { setCardIndex((i) => i + 1); setShowAnswer(false); return; }
    const nextStops = [...new Set([...completedStops, selectedStop])].sort((a, b) => a - b);
    setProgress((p) => {
      const old = p.expedition || FALLBACK_PROGRESS;
      const completedLocations = { ...(old.completedLocations || {}), [region.code]: nextStops };
      const conqueredRegions = { ...(old.conqueredRegions || {}) };
      if (nextStops.length === stopNames.length) conqueredRegions[region.code] = { conqueredAt: Date.now() };
      return { ...p, expedition: { ...old, completedLocations, conqueredRegions } };
    });
    setActiveStop(null); setCardIndex(0); setShowAnswer(false);
  };
  const resetToMap = () => { setRegion(null); setStartedRegion(null); setActiveStop(null); setCardIndex(0); setShowAnswer(false); };

  return (
    <section className="expedition-page">
      <header className="expedition-page-heading">
        <span className="expedition-page-mark"><Compass size={27} strokeWidth={1.8} /></span>
        <div><p>CHẾ ĐỘ PHIÊU LƯU</p><h1>Đoàn thám hiểm</h1><span>Chọn một vùng đất, vượt thử thách và chinh phục từng miền.</span></div>
        <div className="expedition-total"><Flag size={16} /> {Object.keys(expedition.conqueredRegions || {}).length} vùng đã chinh phục</div>
      </header>

      <div className={`expedition-game-layout${region ? " has-region" : ""}`}>
        <div className="expedition-world-card">
          <div className="expedition-world-heading"><div><small>BẢN ĐỒ HÀNH TRÌNH</small><h2>{region ? `Khám phá ${region.label}` : "Chọn vùng đất để bắt đầu"}</h2></div>
            {region && <button className="expedition-back-button" onClick={resetToMap}><Map size={15} /> Toàn cảnh</button>}
          </div>
          <ConquestMap data={{ isMain: true, deck: words }} cards={progress.cards || {}} expeditionMode showExpeditionRoute={!!region} onRegionSelect={(picked) => { setRegion(picked); setStartedRegion(null); setActiveStop(null); setCardIndex(0); setShowAnswer(false); }} conqueredRegions={expedition.conqueredRegions || {}} completedLocationIndices={completedStops} />
          {region && <aside className="expedition-level-card visible" aria-live="polite">
            <div className="expedition-level-top"><span className={`expedition-level-icon${conquered ? " conquered" : ""}`}>{conquered ? <CheckCircle2 size={20} /> : <Target size={20} />}</span><div><small>{conquered ? "ĐÃ CHINH PHỤC" : "VÙNG ĐẤT MỚI"}</small><h2>{region.label}</h2></div></div>
            <div className="expedition-region-stats"><span><MapPin size={14} /> {region.total} từ vựng</span><span><Check size={14} /> {region.learned} từ đã học</span></div>
            {!started && <div className="expedition-prestart"><p className="expedition-level-description">{conquered ? "Bạn đã hoàn thành mọi địa điểm trong vùng này." : `Lộ trình học riêng cho vùng ${region.label}. Bắt đầu để mở các địa điểm và thử thách flashcard.`}</p><button className="primary expedition-start-button" onClick={() => { setStartedRegion(region.code); setActiveStop(null); }} disabled={conquered}><Target size={17} />{conquered ? "Đã hoàn thành vùng này" : "Bắt đầu học"}</button></div>}
            {started && <>
            <p className="expedition-level-description">{conquered ? "Đã hoàn thành toàn bộ địa điểm trong vùng." : "Chọn một địa điểm trên đường mòn. Ôn hết bộ thẻ tại đó để đánh dấu hoàn thành địa điểm."}</p>
            <div className="expedition-stop-list" aria-label="Các địa điểm trong vùng">
              {stopNames.map((name, i) => {
                const done = completedStops.includes(i);
                return <button key={name} className={`expedition-stop${done ? " done" : ""}${selectedStop === i ? " active" : ""}`} onClick={() => startStop(i)} disabled={done}>
                  <span>{done ? <Check size={14} /> : <MapPin size={14} />}</span><b>{name}</b>{done && <small>Hoàn thành</small>}
                </button>;
              })}
            </div>
            {activeStop != null && card && <div className="expedition-flashcard-session">
              <div className="expedition-flashcard-meta"><span><Tent size={14} /> {stopNames[activeStop]}</span><b>{cardIndex + 1}/{stopWords.length}</b></div>
              <button className={`expedition-flashcard${showAnswer ? " revealed" : ""}`} onClick={() => setShowAnswer((value) => !value)} aria-label={showAnswer ? "Ẩn mặt sau thẻ" : "Lật thẻ xem nghĩa"}>
                <small>{showAnswer ? "NGHĨA" : "TỪ VỰNG"}</small><strong>{showAnswer ? card.meaning : card.word}</strong>
                {showAnswer && card.example && <span className="expedition-card-example">{card.example}</span>}
                <span className="expedition-card-hint">{showAnswer ? "Chạm để xem lại từ" : "Chạm thẻ để lật xem nghĩa"}</span>
              </button>
              {!showAnswer ? <button className="expedition-audio-button" onClick={() => speak?.(card.word)}><Volume2 size={15} /> Nghe phát âm</button> : <div className="expedition-card-ratings"><button className="again" onClick={() => rateCard(false)}><RotateCw size={14} /> Chưa nhớ</button><button className="remember" onClick={() => rateCard(true)}><Check size={14} /> Đã nhớ</button></div>}
            </div>}
            {activeStop != null && !card && <p className="expedition-small-note">Địa điểm này chưa có từ vựng để ôn.</p>}
            </>}
          </aside>}
        </div>
      </div>
      <p className="expedition-footer-note"><ShieldCheck size={14} /> Mỗi vùng có thử thách riêng; hoàn thành hành trình để ghi dấu chinh phục trên địa cầu.</p>
    </section>
  );
}
