import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { readCustom, readValues } from "@/lib/items/custom";
import { todayIn } from "@/lib/items/items";
import { readItem, readNamedSets, readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";
import { ItemForm } from "./item-form";
import { LoadFailed } from "./item-load-failed";
import { button, tile } from "./item-styles";

/** The add form, or with an id the edit form. */
export async function ItemFormPage({ locale, id }: { locale: string; id?: string }) {
  const t = await getTranslations("items");
  const client = await createClient();
  if (!client) redirect(`/${locale}`);
  // Without the named sets the form still works.
  const sets = readNamedSets(client).catch(() => []);
  // Without them the form still works, and leaves what is saved as it is.
  const custom = Promise.all([readCustom(client), id ? readValues(client, id) : {}]).catch(() => null);
  const read = await Promise.all([readProfile(client), id ? readItem(client, id) : undefined]).catch(() => null);
  const href = id ? `/${locale}/items/${id}/edit` : `/${locale}/items/new`;
  if (!read) return <LoadFailed href={href} />;
  const [profile, saved] = read;
  if (saved === null) {
    return (
      <section className={tile}>
        <h1 className="text-h2">{t("gone")}</h1>
        <Link href={`/${locale}/items`} className={`${button} mt-3`}>{t("back")}</Link>
      </section>
    );
  }
  const clock = new Date().toLocaleTimeString("en-GB", { timeZone: profile.timezone, hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <h1 className="mb-5 text-lead wrap-anywhere min-[701px]:text-h1">
        {saved ? t("editTitle", { name: saved.item.name }) : t("add")}
      </h1>
      {/* A new version is a new form: the fields start from what was saved. */}
      <ItemForm key={saved?.item.version ?? locale} locale={locale} profile={profile} now={`${todayIn(profile.timezone)} ${clock}`} saved={saved} sets={await sets} custom={await custom} />
    </>
  );
}
