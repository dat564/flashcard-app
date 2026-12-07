import { useEffect, useState } from "react";
import { supabase, isSyncConfigured } from "../lib/supabaseClient";
import { syncNow, deleteMyAccount } from "../lib/sync";
import "../styles/auth.css";

// Đặt trong tab Thống kê (hoặc Cài đặt). Đăng nhập là tùy chọn: không đăng nhập app vẫn học bình thường.
// Props: adapter = đối tượng nối với IndexedDB (xem syncAdapter.example.js)
//        onSynced = gọi sau khi đồng bộ xong để app nạp lại dữ liệu từ IndexedDB
export default function AuthPanel({ adapter, onSynced }) {
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState("signin"); // "signin" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { type: "ok" | "err", text }

  useEffect(() => {
    if (!isSyncConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!isSyncConfigured) {
    return (
      <section className="panel wide auth-panel">
        <h3>Đồng bộ giữa các thiết bị</h3>
        <p className="auth-hint">Chưa bật. Thêm VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY vào file .env để dùng.</p>
      </section>
    );
  }

  const run = async (fn) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ type: "err", text: translateError(e) });
    } finally {
      setBusy(false);
    }
  };

  const doSync = () =>
    run(async () => {
      const r = await syncNow(adapter);
      await onSynced?.(r);
      setMsg({
        type: "ok",
        text: `Đã đồng bộ: gửi lên ${r.cardsUp} thẻ, tải về ${r.cardsDown} thẻ.`,
      });
    });

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          setMsg({ type: "ok", text: "Đã đăng ký. Kiểm tra email để xác nhận, rồi đăng nhập." });
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      setPassword("");
      await doSync();
    });
  };

  const signOut = () => run(() => supabase.auth.signOut());

  const removeAccount = () => {
    const ok = window.confirm(
      "Xóa tài khoản và toàn bộ dữ liệu trên máy chủ? Dữ liệu trong trình duyệt này vẫn được giữ lại."
    );
    if (ok) run(deleteMyAccount);
  };

  if (session) {
    return (
      <section className="panel wide auth-panel">
        <h3>Đồng bộ giữa các thiết bị</h3>
        <p className="auth-user">Đã đăng nhập: <strong>{session.user.email}</strong></p>
        <div className="auth-row">
          <button type="button" className="auth-btn primary" onClick={doSync} disabled={busy}>
            {busy ? "Đang đồng bộ…" : "Đồng bộ ngay"}
          </button>
          <button type="button" className="auth-btn" onClick={signOut} disabled={busy}>Đăng xuất</button>
        </div>
        <button type="button" className="auth-link danger" onClick={removeAccount} disabled={busy}>
          Xóa tài khoản và dữ liệu trên máy chủ
        </button>
        {msg && <p className={`auth-msg ${msg.type}`} role="status">{msg.text}</p>}
      </section>
    );
  }

  return (
    <section className="panel wide auth-panel">
      <h3>Đồng bộ giữa các thiết bị</h3>
      <p className="auth-hint">
        Không bắt buộc. Đăng nhập để sao lưu tiến độ lên máy chủ và học trên nhiều thiết bị.
      </p>
      <form onSubmit={submit} className="auth-form">
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                 autoComplete="email" required />
        </label>
        <label>
          Mật khẩu
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                 autoComplete={mode === "signup" ? "new-password" : "current-password"}
                 minLength={6} required />
        </label>
        <button type="submit" className="auth-btn primary" disabled={busy}>
          {mode === "signup" ? "Đăng ký" : "Đăng nhập"}
        </button>
      </form>
      <button type="button" className="auth-link"
              onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMsg(null); }}>
        {mode === "signup" ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}
      </button>
      {msg && <p className={`auth-msg ${msg.type}`} role="status">{msg.text}</p>}
    </section>
  );
}

function translateError(e) {
  const m = String(e?.message || e);
  if (/Invalid login credentials/i.test(m)) return "Email hoặc mật khẩu không đúng.";
  if (/already registered|already been registered/i.test(m)) return "Email này đã được đăng ký. Hãy đăng nhập.";
  if (/Email not confirmed/i.test(m)) return "Email chưa được xác nhận. Kiểm tra hộp thư.";
  if (/at least 6/i.test(m)) return "Mật khẩu cần ít nhất 6 ký tự.";
  if (/rate limit/i.test(m)) return "Thử quá nhiều lần. Đợi một lúc rồi thử lại.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Không kết nối được máy chủ. Kiểm tra mạng.";
  return m;
}
