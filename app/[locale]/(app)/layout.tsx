import { setRequestLocale } from "next-intl/server";
import { AppMenu } from "@/components/app-menu";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export default async function AppLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="min-h-dvh min-[701px]:grid min-[701px]:grid-cols-[212px_minmax(0,1fr)]">
      <AppMenu locale={locale} />
      <main className="min-w-0 px-3.5 pt-4 pb-21 min-[701px]:pt-6 min-[701px]:pr-7 min-[701px]:pb-7">{children}</main>
    </div>
  );
}
