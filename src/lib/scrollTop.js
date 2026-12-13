// Cuộn về đầu trang: vùng cuộn chính của app là .main (và vài khung con như .start)
export function scrollToTop() {
  window.scrollTo(0, 0);
  document
    .querySelectorAll(".main, .main .start, .main .summary")
    .forEach((el) => el.scrollTo?.(0, 0));
}
