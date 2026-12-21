import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { flushSaves, getSaveState, onSaveState, pendingKeptOnDevice } from "../lib/storageCloud";
import { translateAuthError } from "../lib/authErrors";
import "../styles/auth.css";

const STATE_TEXT = {
  saved: "Tiến độ đã được lưu lên tài khoản.",
  saving: "Đang lưu…",
  error: "Chưa lưu được lên máy chủ. App sẽ tự thử lại khi có mạng.",
};

// Thông tin tài khoản (đặt trong tab Thống kê). Dữ liệu tự lưu theo tài khoản, không cần bấm đồng bộ.
export default function AuthPanel() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState(getSaveState());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? ""));
    return onSaveState(setState);
  }, []);

  const signOut = async () => {
    setBusy(true);
    setMsg("");
    try {
      const ok = await flushSaves();
      const warn = pendingKeptOnDevice()
        ? "Còn tiến độ chưa lưu được lên máy chủ. Phần đó được giữ trên máy này và sẽ gửi khi bạn đăng nhập lại tại đây. Vẫn đăng xuất?"
        : "Còn tiến độ chưa lưu được lên máy chủ. Đăng xuất sẽ làm mất phần đó. Vẫn đăng xuất?";
      if (!ok && !window.confirm(warn)) return;
      await supabase.auth.signOut({ scope: "local" });
    } catch (e) {
      setMsg(translateAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const removeAccount = async () => {
    if (!window.confirm("Xóa vĩnh viễn tài khoản và TOÀN BỘ tiến độ trên máy chủ? Không thể khôi phục.")) return;
    setBusy(true);
    setMsg("");
    try {
      const { error } = await supabase.rpc("delete_my_account");
      if (error) throw error;
      await supabase.auth.signOut({ scope: "local" });
    } catch (e) {
      setMsg(translateAuthError(e));
      setBusy(false);
    }
  };

  return (
    <section className="panel wide auth-panel">
      <h3>Tài khoản</h3>
      <p className="auth-user">
        Đã đăng nhập: <strong>{email}</strong>
      </p>
      <p className={`auth-msg ${state === "error" ? "err" : ""}`} role="status">{STATE_TEXT[state]}</p>
      <div className="auth-row">
        <button type="button" className="auth-btn" onClick={signOut} disabled={busy}>Đăng xuất</button>
      </div>
      <button type="button" className="auth-link danger" onClick={removeAccount} disabled={busy}>
        Xóa tài khoản và toàn bộ dữ liệu trên máy chủ
      </button>
      {msg && <p className="auth-msg err" role="alert">{msg}</p>}
    </section>
  );
}
