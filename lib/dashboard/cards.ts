// The dashboard's cards: which show and in what order is the user's choice.
export const cards = ["decide", "next90", "coming", "figures", "readiness", "sameDay", "costs", "categories", "activity"] as const;
export type Card = (typeof cards)[number];

const isCard = (value: unknown): value is Card => (cards as readonly unknown[]).includes(value);

/** Null when nothing was chosen. An empty list is a choice too. */
export const shownCards = (saved: readonly unknown[] | null): Card[] =>
  saved ? [...new Set(saved.filter(isCard))] : [...cards];
