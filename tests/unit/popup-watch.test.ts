import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { watchPopup } from "@/lib/auth/popup-watch";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function watch() {
  const window = { focused: true };
  const closed = vi.fn();
  const stop = watchPopup(() => window.focused, closed);
  return { window, closed, stop };
}

test("Google's window opened then closed with no token is reported once", () => {
  const { window, closed } = watch();
  window.focused = false;
  vi.advanceTimersByTime(3000);
  expect(closed).not.toHaveBeenCalled();
  window.focused = true;
  vi.advanceTimersByTime(5000);
  expect(closed).toHaveBeenCalledTimes(1);
});

test("a token arriving just after the window closes stops the report", () => {
  const { window, closed, stop } = watch();
  window.focused = false;
  vi.advanceTimersByTime(1000);
  window.focused = true;
  vi.advanceTimersByTime(600);
  stop();
  vi.advanceTimersByTime(5000);
  expect(closed).not.toHaveBeenCalled();
});

test("nothing is reported if no window ever opened", () => {
  const { closed } = watch();
  vi.advanceTimersByTime(60_000);
  expect(closed).not.toHaveBeenCalled();
});
