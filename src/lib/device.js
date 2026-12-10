import { supabase, DEVICE_ID } from "./supabaseClient";

// Đặt thiết bị này làm thiết bị đang hoạt động (đá thiết bị khác ra)
export async function claimDevice() {
  const { error } = await supabase.rpc("claim_device", {
    p_device_id: DEVICE_ID,
  });
  if (error) throw error;
}

// "yes": thiết bị này đang hoạt động · "no": thiết bị khác đã chiếm · "none": chưa có ai
export async function deviceStatus(userId) {
  let query = supabase.from("active_device").select("device_id");
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return "none";
  return data.device_id === DEVICE_ID ? "yes" : "no";
}

// Trạng thái duyệt, quyền admin và thiết bị của tài khoản đang đăng nhập
export async function sessionCheck() {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user?.id;
  if (!userId) throw new Error("Chưa đăng nhập.");

  const [profile, device] = await Promise.all([
    // phải lọc theo user_id vì admin đọc được hồ sơ của mọi người
    supabase
      .from("profiles")
      .select("status,is_admin")
      .eq("user_id", userId)
      .maybeSingle(),
    deviceStatus(userId),
  ]);
  if (profile.error) throw profile.error;

  return {
    status: profile.data?.status ?? "pending",
    is_admin: Boolean(profile.data?.is_admin),
    device,
  };
}

// Nghe thay đổi theo thời gian thực; trả về hàm hủy đăng ký
export function watchDevice(userId, onChange) {
  const ch = supabase
    .channel(`device:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "active_device",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => onChange(payload.new?.device_id)
    )
    .subscribe();
  return () => supabase.removeChannel(ch);
}
