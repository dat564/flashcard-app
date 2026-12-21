// Hàng chờ ghi lên máy chủ, giữ tạm trong IndexedDB của máy này (mỗi tài khoản một bản ghi).
// Chỉ chứa phần CHƯA gửi được: thẻ đổi, meta, lượt ôn mới, lượt ôn đã hoàn tác, lệnh xóa nhật ký.
// Gửi xong là xóa bản ghi. Mất mạng rồi đóng tab thì lần đăng nhập sau trên máy này sẽ gửi lại.
// Cùng DB có store "snap": bản tiến độ đã được máy chủ xác nhận, để lần mở app sau vào học ngay
// không phải chờ mạng (xem loadFromDevice trong storageCloud.js). Xóa khi đăng xuất / bị đá ra.
// Không có IndexedDB (trình duyệt chặn, chế độ riêng tư...) thì mọi hàm thành no-op.
const DB = "toeic-outbox";
const STORE = "outbox";
const SNAP = "snap";
const OPEN_TIMEOUT_MS = 1500;

let db = null;
let opening = null;

function open() {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    const done = (v) => resolve(v);
    const timer = setTimeout(() => done(null), OPEN_TIMEOUT_MS);
    try {
      if (typeof indexedDB === "undefined") {
        clearTimeout(timer);
        return done(null);
      }
      const req = indexedDB.open(DB, 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const name of [STORE, SNAP]) if (!d.objectStoreNames.contains(name)) d.createObjectStore(name);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        done(req.result);
      };
      req.onerror = req.onblocked = () => {
        clearTimeout(timer);
        done(null);
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  }).then((d) => {
    db = d;
    if (!d) opening = null; // lần sau thử mở lại
    return d;
  });
  return opening;
}

export const outboxReady = () => !!db;

async function read(store, uid) {
  const d = await open();
  if (!d || !uid) return null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(store, "readonly").objectStore(store).get(uid);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// Mở giao dịch ngay (đồng bộ) để kịp chạy cả khi gọi trong pagehide;
// các giao dịch readwrite trên cùng store chạy đúng thứ tự tạo nên bản sau thắng.
function write(store, uid, rec) {
  if (!db || !uid) return;
  try {
    const s = db.transaction(store, "readwrite").objectStore(store);
    if (rec) s.put(rec, uid);
    else s.delete(uid);
  } catch {
    /* hết dung lượng / DB bị đóng: bỏ qua, vẫn còn bản trong RAM và cảnh báo beforeunload */
  }
}

/** Đọc hàng chờ còn sót của tài khoản uid (null nếu không có / không đọc được). */
export const readOutbox = (uid) => read(STORE, uid);
/** Ghi (rec) hoặc xóa (rec = null) hàng chờ của uid. */
export const writeOutbox = (uid, rec) => write(STORE, uid, rec);

/** Bản tiến độ đã lưu trên máy của uid: { cards, meta (chuỗi JSON), reviews, at } hoặc null. */
export const readSnapshot = (uid) => read(SNAP, uid);
export const writeSnapshot = (uid, rec) => write(SNAP, uid, rec);
/** Xóa bản tiến độ trên máy (đăng xuất / bị đá / hủy duyệt). Mở DB nếu chưa mở. */
export async function deleteSnapshot(uid) {
  if (!uid) return;
  await open();
  write(SNAP, uid, null);
}

export { open as openOutbox };

export function __resetOutboxForTests() {
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  db = null;
  opening = null;
}
