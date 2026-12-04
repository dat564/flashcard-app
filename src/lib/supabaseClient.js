// Khởi tạo Supabase. Nếu chưa cấu hình biến môi trường thì app chạy offline như cũ.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSyncConfigured = Boolean(url && anonKey);

// Chỉ dùng anon key ở frontend. TUYỆT ĐỐI không đưa service_role key vào đây.
export const supabase = isSyncConfigured
  ? createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
