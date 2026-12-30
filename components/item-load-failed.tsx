import { useTranslations } from "next-intl";
import { button, tile } from "./item-styles";

export function LoadFailed({ href }: { href: string }) {
  const t = useTranslations("items");
  return (
    <section className={tile}>
      <p role="alert">{t("loadFailed")}</p>
      {/* A full load, so that nothing cached is shown again. */}
      <a href={href} className={`${button} mt-3`}>{t("retry")}</a>
    </section>
  );
}
