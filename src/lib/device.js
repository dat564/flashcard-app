import { supabase, DEVICE_ID } from "./supabaseClient";

// Đặt thiết bị này làm thiết bị đang hoạt động (đá thiết bị khác ra)
export async function claimDevice() {
  const { error } = await supabase.rpc("claim_device", { p_device_id: DEVICE_ID });
  if (error) throw error;
}

// "yes": thiết bị này đang hoạt động · "no": thiết bị khác đã chiếm · "none": chưa có ai
export async function deviceStatus() {
  const { data, error } = await supabase.from("active_device").select("device_id").maybeSingle();
  if (error) throw error;
  if (!data) return "none";
  return data.device_id === DEVICE_ID ? "yes" : "no";
}

// Nghe thay đổi theo thời gian thực; trả về hàm hủy đăng ký
export function watchDevice(userId, onChange) {
  const ch = supabase
    .channel(`device:${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "active_device", filter: `user_id=eq.${userId}` },
      (payload) => onChange(payload.new?.device_id)
    )
    .subscribe();
  return () => supabase.removeChannel(ch);
}
