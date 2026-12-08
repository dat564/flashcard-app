import { useEffect, useState } from "react";

const Q = "(max-width: 760px)";

export function useIsMobile() {
  const [m, setM] = useState(() => !!window.matchMedia?.(Q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(Q);
    if (!mq) return undefined;
    const h = (e) => setM(e.matches);
    mq.addEventListener?.("change", h);
    return () => mq.removeEventListener?.("change", h);
  }, []);
  return m;
}
