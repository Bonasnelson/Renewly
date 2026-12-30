"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { removeCustom, saveCategory, saveField } from "@/app/[locale]/(app)/settings/categories/actions";
import { colours, fieldTypes, icons, type CustomProblem, type OwnCategory, type OwnField } from "@/lib/items/custom";
import { CategoryMark } from "./category-mark";
import { Select } from "./item-select";
import { button, field, tile } from "./item-styles";
import { useOnline } from "./offline";

const summary = "flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 py-2 wrap-anywhere";

/** The user's own categories and extra fields, in Settings. */
export function CustomEditor({ categories, fields }: { categories: OwnCategory[]; fields: OwnField[] }) {
  const t = useTranslations("settings.custom");

  return (
    <div className="flex max-w-160 flex-col gap-4">
      <section className={`${tile} flex flex-col gap-2`}>
        <h2 className="text-h2">{t("categories")}</h2>
        <p className="text-muted">{t("categoriesIntro")}</p>
        {categories.map((one) => (
          <details key={one.id}>
            <summary className={summary}><CategoryMark category={one} /></summary>
            <Entry kind="category" saved={one} />
          </details>
        ))}
        {categories.length < 20 ? (
          <details>
            <summary className={`${summary} font-semibold`}>{t("addCategory")}</summary>
            <Entry kind="category" />
          </details>
        ) : (
          <p>{t("fullCategories")}</p>
        )}
      </section>
      <section className={`${tile} flex flex-col gap-2`}>
        <h2 className="text-h2">{t("fields")}</h2>
        <p className="text-muted">{t("fieldsIntro")}</p>
        {fields.map((one) => (
          <details key={one.id}>
            <summary className={summary}>
              <span className="font-semibold">{one.name}</span>
              <span className="text-muted">{t(`types.${one.type}`)}</span>
            </summary>
            <Entry kind="field" saved={one} />
          </details>
        ))}
        {fields.length < 10 ? (
          <details>
            <summary className={`${summary} font-semibold`}>{t("addField")}</summary>
            <Entry kind="field" />
          </details>
        ) : (
          <p>{t("fullFields")}</p>
        )}
      </section>
    </div>
  );
}

type EntryProps = { kind: "category"; saved?: OwnCategory } | { kind: "field"; saved?: OwnField };

function Entry({ kind, saved }: EntryProps) {
  const t = useTranslations("settings.custom");
  // Made once for a new entry, so a second press saves one.
  const id = useRef(saved?.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState<CustomProblem | null>(null);
  const [done, setDone] = useState(false);
  const [busy, startTransition] = useTransition();
  const online = useOnline();
  const category = kind === "category" ? (saved as OwnCategory | undefined) : undefined;

  const run = (call: () => Promise<CustomProblem | null>, after?: () => void) =>
    startTransition(async () => {
      setDone(false);
      const result = await call().catch(() => "failed" as const);
      setProblem(result);
      if (!result) after?.();
    });

  return (
    <div className="flex flex-col gap-3 py-2">
      <form
        noValidate
        className="flex flex-col gap-3"
        // Not `action`: React would reset the form, losing what was typed after a refusal.
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          run(
            () => (kind === "category" ? saveCategory : saveField)((id.current ??= crypto.randomUUID()), data),
            () => {
              setDone(true);
              if (!saved) {
                form.reset();
                id.current = undefined;
              }
            },
          );
        }}
      >
        <label className="flex flex-col gap-1">
          {t("name")}
          <input name="name" maxLength={40} autoComplete="off" defaultValue={saved?.name} aria-invalid={problem === "name" || problem === "taken" || undefined} className={field} />
        </label>
        {kind === "category" ? (
          <div className="grid gap-3 min-[500px]:grid-cols-2">
            <Select label={t("icon")} name="icon" defaultValue={category?.icon ?? icons[0]}>
              {icons.map((value) => <option key={value} value={value}>{t(`icons.${value}`)}</option>)}
            </Select>
            <Select label={t("colour")} name="colour" defaultValue={category?.colour ?? colours[0]}>
              {colours.map((value) => <option key={value} value={value}>{t(`colours.${value}`)}</option>)}
            </Select>
          </div>
        ) : (
          // The type is fixed once made: the values already typed were checked against it.
          !saved && (
            <Select label={t("type")} name="type" defaultValue="text">
              {fieldTypes.map((value) => <option key={value} value={value}>{t(`types.${value}`)}</option>)}
            </Select>
          )
        )}
        {kind === "field" && saved && <input type="hidden" name="type" value={(saved as OwnField).type} />}
        <p role="alert" className="font-semibold text-warning empty:hidden">{!busy && problem && t(`errors.${problem}`)}</p>
        <p role="status" className="empty:hidden">{!busy && done && t("saved")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !online} className={button}>{t("save")}</button>
          {saved && (
            <button type="button" disabled={busy || !online} className={`${button} border-warning text-warning`} onClick={() => dialog.current?.showModal()}>
              {t("delete")}
            </button>
          )}
        </div>
      </form>
      {saved && (
        <dialog ref={dialog} aria-label={t("deleteTitle", { name: saved.name })} className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50">
          <h3 className="text-h2 wrap-anywhere">{t("deleteTitle", { name: saved.name })}</h3>
          <p className="mt-2">{t(kind === "category" ? "deleteCategoryBody" : "deleteFieldBody")}</p>
          <form method="dialog" className="mt-4 flex flex-wrap justify-end gap-2">
            <button className={button}>{t("keep")}</button>
            <button className={`${button} border-warning text-warning`} onClick={() => run(() => removeCustom(kind, saved.id))}>{t("delete")}</button>
          </form>
        </dialog>
      )}
    </div>
  );
}
