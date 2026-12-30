"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const add = "flex items-center justify-center bg-text px-1 text-center font-semibold text-background";
const entry = `flex min-h-14 items-center justify-center px-1 text-center text-small text-muted hover:text-text aria-[current=page]:font-bold aria-[current=page]:text-text min-[701px]:min-h-11 min-[701px]:justify-start min-[701px]:rounded-md min-[701px]:px-3 min-[701px]:text-body min-[701px]:aria-[current=page]:bg-surface`;

// Icon paths from Lucide (lucide.dev, ISC licence): only these two stand without a written label.
const icons = {
  bell: (
    <>
      <path d="M10.268 21a2 2 0 0 0 3.464 0" />
      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
};

/** Sidebar on wide screens. On phones a bottom bar, with Notifications and Settings at the top right. */
export function AppMenu({ locale, unread }: { locale: string; unread: number }) {
  const t = useTranslations("common");
  const items = useTranslations("items");
  const notifications = useTranslations("notifications");
  const path = usePathname();

  const link = (page: string) => {
    const href = `/${locale}/${page}`;
    return { href, "aria-current": path === href ? ("page" as const) : undefined };
  };
  const badge = unread > 0 && (
    <span className="ml-1 rounded-full bg-accent px-1.5 text-small font-semibold text-surface tabular-nums">
      {unread > 99 ? "99+" : unread}
      <span className="sr-only"> {notifications("unread")}</span>
    </span>
  );
  const main = (page: "dashboard" | "items" | "calendar" | "analytics", extra = "") => (
    <Link {...link(page)} className={`${entry} ${extra}`}>
      {t(`menu.${page}`)}
    </Link>
  );

  return (
    <>
      <header className="flex justify-end gap-1 px-2 pt-2 min-[701px]:hidden">
        {(["notifications", "settings"] as const).map((page) => (
          <Link
            key={page}
            {...link(page)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-muted hover:text-text aria-[current=page]:bg-surface aria-[current=page]:text-text"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]">
              {icons[page === "notifications" ? "bell" : "settings"]}
            </svg>
            <span className="sr-only">{page === "notifications" ? notifications("title") : t("menu.settings")}</span>
            {page === "notifications" && badge}
          </Link>
        ))}
      </header>
      <nav
        aria-label={t("menu.label")}
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border bg-surface min-[701px]:sticky min-[701px]:top-0 min-[701px]:flex min-[701px]:h-dvh min-[701px]:flex-col min-[701px]:gap-1 min-[701px]:border-t-0 min-[701px]:bg-transparent min-[701px]:px-3.5 min-[701px]:py-6"
      >
        <p className="hidden px-3 pb-5 text-lead min-[701px]:block">{t("appName")}</p>
        {main("dashboard")}
        {main("items")}
        {/* Add is written twice, so reading order matches what each width shows. */}
        <Link {...link("items/new")} className={`${add} min-h-14 text-small min-[701px]:hidden`}>
          {items("addShort")}
        </Link>
        {main("calendar")}
        {main("analytics")}
        <Link {...link("items/new")} className={`${add} mt-3 min-h-11 rounded-full max-[700px]:hidden`}>
          {items("add")}
        </Link>
        <Link {...link("notifications")} className={`${entry} mt-auto max-[700px]:hidden`}>
          {notifications("title")}
          {badge}
        </Link>
        <Link {...link("settings")} className={`${entry} max-[700px]:hidden`}>
          {t("menu.settings")}
        </Link>
      </nav>
    </>
  );
}
