/**
 * Reports a window that took the focus from the page and gave it back with nothing:
 * Google's sign-in window, closed. Call the returned function when the token arrives.
 */
export function watchPopup(hasFocus: () => boolean, onClosed: () => void): () => void {
  let left = false;
  let backFor = 0;
  const timer = setInterval(() => {
    if (!hasFocus()) {
      left = true;
      backFor = 0;
    } else if (left && ++backFor > 3) {
      stop(); // about a second and a half, so a token still on its way can arrive
      onClosed();
    }
  }, 500);
  const stop = () => clearInterval(timer);
  return stop;
}
