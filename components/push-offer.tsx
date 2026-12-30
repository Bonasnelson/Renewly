"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { declinePushOffer } from "@/app/[locale]/(app)/settings/push-actions";
import { button } from "./item-styles";
import { PushTurnOn } from "./push-turn-on";

/** Offered on an item with reminders, until a device is on or the user says not now. */
export function PushOffer({ publicKey }: { publicKey: string }) {
  const t = useTranslations("settings.push");
  const [declined, setDeclined] = useState(false);
  if (declined) return null;

  return (
    <div className="flex flex-col gap-2 rounded-md border-[1.5px] border-border p-3">
      <p>{t("offer")}</p>
      <div className="flex flex-wrap gap-2">
        <PushTurnOn publicKey={publicKey} />
        <button
          type="button"
          className={button}
          onClick={() => {
            setDeclined(true);
            // If it is not recorded, the offer only comes back.
            void declinePushOffer().catch(() => false);
          }}
        >
          {t("notNow")}
        </button>
      </div>
    </div>
  );
}
