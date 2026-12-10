import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { sessionCheck } from "../lib/device";
import { translateAuthError } from "../lib/authErrors";
import "../styles/auth.css";

const LABEL = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };
const ORDER = { pending: 0, approved: 1, rejected: 2 };

// Chỉ hiện với admin. Duyệt / từ chối / thu hồi tài khoản.
export default function AdminPanel() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [myId, setMyId] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const c = await sessionCheck();
      setIsAdmin(Boolean(c.is_admin));
      if (!c.is_admin) return;
      const [{ data: s }, { data, error }] = await Promise.all([
        supabase.auth.getSession(),
        supabase.from("profiles").select("user_id,email,status,is_admin,created_at"),
      ]);
      if (error) throw error;
      setMyId(s.session?.user?.id ?? null);
      setRows(
        [...data].sort(
          (a, b) => ORDER[a.status] - ORDER[b.status] || new Date(b.created_at) - new Date(a.created_at)
        )
      );
    } catch (e) {
      setMsg(translateAuthError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (userId, status) => {
    setBusy(true);
    setMsg("");
    const { error } = await supabase.rpc("admin_set_status", { p_user: userId, p_status: status });
    if (error) setMsg(translateAuthError(error));
    await load();
    setBusy(false);
  };

  if (!isAdmin) return null;
  const pending = rows.filter((r) => r.status === "pending").length;

  return (
    <section className="panel wide auth-panel">
      <h3>
        Quản trị: duyệt tài khoản {pending > 0 && <span className="admin-badge">{pending} chờ duyệt</span>}
      </h3>
      {rows.length === 0 && <p className="auth-hint">Chưa có tài khoản nào.</p>}
      <ul className="admin-list">
        {rows.map((r) => (
          <li key={r.user_id} className="admin-row">
            <div className="admin-who">
              <strong>{r.email}</strong>
              <span className={`admin-status ${r.status}`}>
                {LABEL[r.status]}
                {r.is_admin ? " · admin" : ""}
              </span>
            </div>
            {r.user_id !== myId && (
              <div className="auth-row">
                {r.status !== "approved" && (
                  <button type="button" className="auth-btn primary" disabled={busy}
                          onClick={() => setStatus(r.user_id, "approved")}>
                    Duyệt
                  </button>
                )}
                {r.status === "pending" && (
                  <button type="button" className="auth-btn" disabled={busy}
                          onClick={() => setStatus(r.user_id, "rejected")}>
                    Từ chối
                  </button>
                )}
                {r.status === "approved" && (
                  <button type="button" className="auth-btn" disabled={busy}
                          onClick={() => window.confirm(`Thu hồi quyền của ${r.email}?`) && setStatus(r.user_id, "rejected")}>
                    Thu hồi
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="auth-link" onClick={load} disabled={busy}>Tải lại danh sách</button>
      {msg && <p className="auth-msg err" role="alert">{msg}</p>}
    </section>
  );
}
