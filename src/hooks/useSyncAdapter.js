import { useMemo, useRef } from "react";
import { createSyncAdapter } from "../lib/syncAdapter";

// Tạo adapter đồng bộ luôn đọc được `progress` mới nhất mà không phải tạo lại mỗi lần render.
export function useSyncAdapter(progress, setProgress) {
  const ref = useRef(progress);
  ref.current = progress;
  return useMemo(
    () => createSyncAdapter({ getProgress: () => ref.current, setProgress }),
    [setProgress]
  );
}
