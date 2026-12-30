import { useLocale, useTranslations } from "next-intl";
import { button } from "@/components/item-styles";

export default function NotFound() {
  const t = useTranslations("common.missing");

  return (
    <main className="mx-auto flex max-w-160 flex-col items-start gap-3 p-6">
      <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
      <p>{t("body")}</p>
      <a href={`/${useLocale()}`} className={button}>
        {t("home")}
      </a>
    </main>
  );
}
