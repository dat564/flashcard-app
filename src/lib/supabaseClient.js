// Khởi tạo Supabase. Phiên đăng nhập được lưu lâu dài trong localStorage và tự làm mới.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSyncConfigured = Boolean(url && anonKey);
export const STORAGE_KEY = "toeic-recall-auth";
const DEVICE_KEY = "toeic-recall-device-id";

const uuid = () =>
  globalThis.crypto?.randomUUID?.() ||
  "d-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

// Mã định danh của thiết bị (đúng hơn: của bản cài trên trình duyệt này), tạo một lần rồi giữ mãi.
export const DEVICE_ID = (() => {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) localStorage.setItem(DEVICE_KEY, (id = uuid()));
    return id;
  } catch {
    return uuid();
  }
})();

// Chỉ dùng anon key ở frontend. TUYỆT ĐỐI không đưa service_role key vào đây.
export const supabase = isSyncConfigured
  ? createClient(url, anonKey, {
      auth: {
        storageKey: STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      // Gửi kèm mọi request để server (RLS) biết request đến từ thiết bị nào
      global: { headers: { "x-device-id": DEVICE_ID } },
    })
  : null;
