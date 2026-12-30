import { setRequestLocale } from "next-intl/server";
import { AppMenu } from "@/components/app-menu";
import { Offline } from "@/components/offline";
import { Theme } from "@/components/theme";
import { unreadCount } from "@/lib/items/notifications";
import { createClient } from "@/lib/supabase/server";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export default async function AppLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const client = await createClient();
  // Row rules limit this to the reader's own row. Without one, the system's theme stays.
  const { data: profile } = client
    ? await client.from("profiles").select("theme").maybeSingle()
    : { data: null };

  const unread = client ? await unreadCount(client) : 0;

  return (
    <div className="min-h-dvh min-[701px]:grid min-[701px]:grid-cols-[212px_minmax(0,1fr)]">
      {(profile?.theme === "light" || profile?.theme === "dark") && <Theme theme={profile.theme} />}
      <AppMenu locale={locale} unread={unread} />
      <main className="min-w-0 px-3.5 pt-1 pb-21 min-[701px]:pt-6 min-[701px]:pr-7 min-[701px]:pb-7">
        <Offline />
        {children}
      </main>
    </div>
  );
}
