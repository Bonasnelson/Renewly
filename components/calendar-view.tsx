"use client";

import dynamic from "next/dynamic";

/** The calendar draws only in the browser: its first view depends on the width of the screen. */
export const CalendarView = dynamic(() => import("./calendar-board").then((module) => module.CalendarBoard), {
  ssr: false,
  loading: () => <div className="h-96 rounded-lg bg-surface" />,
});
