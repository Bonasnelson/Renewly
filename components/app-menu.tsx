"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

/** Sidebar on wide screens, bottom bar on phones. Later screens join the list with their phase. */
export function AppMenu({ locale, unread }: { locale: string; unread: number }) {
  const t = useTranslations("common");
  const items = useTranslations("items");
  const notifications = useTranslations("notifications");
  const path = usePathname();

  return (
    <nav
      aria-label={t("menu.label")}
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border bg-surface min-[701px]:sticky min-[701px]:top-0 min-[701px]:flex min-[701px]:h-dvh min-[701px]:flex-col min-[701px]:gap-1 min-[701px]:border-t-0 min-[701px]:bg-transparent min-[701px]:px-3.5 min-[701px]:py-6"
    >
      <p className="hidden px-3 pb-5 text-lead min-[701px]:block">{t("appName")}</p>
      {(["items", "calendar", "new", "notifications", "settings"] as const).map((page) => (
        <Link
          key={page}
          href={`/${locale}/${page === "new" ? "items/new" : page}`}
          // Add sits in the middle of the phone bar; wide screens have the button on the list.
          aria-current={path === `/${locale}/${page === "new" ? "items/new" : page}` ? "page" : undefined}
          className={`${page === "new" ? "min-[701px]:hidden " : ""}flex min-h-14 items-center justify-center px-1 text-center text-small text-muted hover:text-text aria-[current=page]:font-bold aria-[current=page]:text-text min-[701px]:min-h-11 min-[701px]:justify-start min-[701px]:rounded-md min-[701px]:text-body min-[701px]:aria-[current=page]:bg-surface`}
        >
          {page === "new" ? items("addShort") : page === "notifications" ? notifications("menu") : t(`menu.${page}`)}
          {page === "notifications" && unread > 0 && (
            <span className="ml-1 rounded-full bg-accent px-1.5 font-semibold text-surface tabular-nums">
              {unread > 99 ? "99+" : unread}
              <span className="sr-only"> {notifications("unread")}</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
