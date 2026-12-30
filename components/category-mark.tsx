import type { OwnCategory } from "@/lib/items/custom";

// Icon paths from Lucide (lucide.dev, ISC licence).
const paths: Record<OwnCategory["icon"], string> = {
  home: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  car: "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.700 10.600 16 10 16 10s-1.300-1.400-2.200-2.300c-.5-.4-1.1-.7-1.800-.7H5c-.6 0-1.100.4-1.400.900l-1.400 2.900A3.700 3.700 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  heart: "M19 14c1.490-1.460 3-3.210 3-5.500A5.500 5.500 0 0 0 16.500 3c-1.760 0-3 .5-4.500 2-1.500-1.500-2.740-2-4.500-2A5.500 5.500 0 0 0 2 8.500c0 2.300 1.500 4.050 3 5.500l7 7z",
  briefcase: "M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z",
  book: "M4 19.500v-15A2.500 2.500 0 0 1 6.500 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.500a1 1 0 0 1 0-5H20",
  star: "M11.525 2.295a.53.53 0 0 1 .95 0l2.310 4.679a2.123 2.123 0 0 0 1.595 1.160l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.140a.53.53 0 0 1-.771.560l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.010a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.160 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.160z",
};
const tones: Record<OwnCategory["colour"], string> = {
  accent: "text-accent", "accent-soft": "text-accent-soft", text: "text-text", muted: "text-muted",
};

/** A user's category: its icon in its colour, always beside its name. */
export function CategoryMark({ category }: { category: Pick<OwnCategory, "name" | "colour" | "icon"> }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-4 shrink-0 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round] ${tones[category.colour] ?? ""}`}>
        <path d={paths[category.icon] ?? paths.star} />
      </svg>
      <span className="wrap-anywhere">{category.name}</span>
    </span>
  );
}
