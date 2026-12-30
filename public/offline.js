// The page shown when a screen cannot load. It reads the copy of lib/offline/copy.ts.
const lang = location.pathname.startsWith("/fr") ? "fr" : "en";
const text = {
  en: {
    title: "You are offline",
    saved: "Your dates as saved on {date}. Nothing can be changed here.",
    none: "No copy is kept on this device. You can turn one on in Settings once you are back online.",
    retry: "Try again",
  },
  fr: {
    title: "Vous êtes hors ligne",
    saved: "Vos dates telles qu’enregistrées le {date}. Rien ne peut être modifié ici.",
    none: "Aucune copie n’est conservée sur cet appareil. Vous pourrez l’activer dans les réglages une fois de retour en ligne.",
    retry: "Réessayer",
  },
}[lang];
const format = (date, options) => new Intl.DateTimeFormat(`${lang}-CA`, options).format(new Date(date));

let copy = null;
try {
  copy = JSON.parse(localStorage.getItem("renewly-offline") ?? "null");
} catch {
  // Unreadable is the same as none.
}

document.documentElement.lang = lang;
document.querySelector("h1").textContent = text.title;
document.getElementById("note").textContent = copy
  ? text.saved.replace("{date}", format(copy.savedAt, { dateStyle: "medium", timeStyle: "short" }))
  : text.none;
for (const item of copy?.items ?? []) {
  // textContent only: names are what the user typed.
  const row = document.createElement("li");
  const name = document.createElement("strong");
  name.textContent = item.name;
  const cost = item.cost === null ? "" : `, ${new Intl.NumberFormat(`${lang}-CA`, { style: "currency", currency: item.currency }).format(item.cost)}`;
  row.append(name, format(item.due_date, { dateStyle: "long", timeZone: "UTC" }) + cost);
  document.querySelector("ul").append(row);
}
const retry = document.querySelector("button");
retry.textContent = text.retry;
retry.addEventListener("click", () => location.reload());
