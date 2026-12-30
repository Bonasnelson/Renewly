// What may be attached. The content decides the type, never the name or what the browser says.

export const MAX_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 10;
const MAX_NAME = 120;

const types = [
  { type: "application/pdf", head: [0x25, 0x50, 0x44, 0x46, 0x2d], ending: /\.pdf$/i, fallback: ".pdf" },
  { type: "image/jpeg", head: [0xff, 0xd8, 0xff], ending: /\.jpe?g$/i, fallback: ".jpg" },
  { type: "image/png", head: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ending: /\.png$/i, fallback: ".png" },
] as const;

export type DocumentType = (typeof types)[number]["type"];
export const ACCEPT = types.map(({ type }) => type).join(",");

export type FileCheck =
  | { ok: true; name: string; type: DocumentType; size: number }
  | { ok: false; reason: "empty" | "too-large" | "type" };

/** The name to store and to save under: no folder or hidden character, and an ending that fits. */
function cleanName(given: string, { ending, fallback }: (typeof types)[number]) {
  const plain = given.split(/[/\\]/).pop()!.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  const suffix = plain.match(ending)?.[0] ?? fallback;
  let base = "";
  // By character, so that none is cut in half.
  for (const character of plain.replace(ending, "")) {
    if (base.length + character.length + suffix.length > MAX_NAME) break;
    base += character;
  }
  return (base.trim() || "file") + suffix;
}

export function checkFile(name: string, bytes: Uint8Array): FileCheck {
  if (bytes.length === 0) return { ok: false, reason: "empty" };
  if (bytes.length > MAX_BYTES) return { ok: false, reason: "too-large" };
  const found = types.find(({ head }) => head.every((byte, i) => bytes[i] === byte));
  if (!found) return { ok: false, reason: "type" };
  return { ok: true, name: cleanName(name, found), type: found.type, size: bytes.length };
}
