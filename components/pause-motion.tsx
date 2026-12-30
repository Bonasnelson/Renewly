"use client";

import { useEffect, useState } from "react";

/** Stops the looping motion of the landing page, which starts by itself. */
export function PauseMotion({ pause, play }: { pause: string; play: string }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("paused", paused);
    return () => document.documentElement.classList.remove("paused");
  }, [paused]);
  return (
    <button type="button" className="pause" onClick={() => setPaused(!paused)}>
      {paused ? play : pause}
    </button>
  );
}
