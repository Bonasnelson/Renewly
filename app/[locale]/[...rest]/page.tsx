import { notFound } from "next/navigation";

// Sends every unknown address under a language to that language's not-found page.
export default function Unknown() {
  notFound();
}
