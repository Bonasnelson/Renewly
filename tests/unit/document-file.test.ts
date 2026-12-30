import { describe, expect, test } from "vitest";
import { checkFile, MAX_BYTES } from "@/lib/documents/file";

const file = (head: number[], size = head.length) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const pdf = [...Buffer.from("%PDF-1.7\n")];
const jpeg = [0xff, 0xd8, 0xff, 0xe0];
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("checkFile", () => {
  test.each([
    ["policy.pdf", pdf, "application/pdf"],
    ["photo.JPEG", jpeg, "image/jpeg"],
    ["photo.jpg", jpeg, "image/jpeg"],
    ["scan.png", png, "image/png"],
  ])("accepts %s", (name, head, type) => {
    expect(checkFile(name, file(head))).toEqual({ ok: true, name, type, size: head.length });
  });

  test("refuses a renamed HTML file", () => {
    expect(checkFile("invoice.pdf", file([...Buffer.from("<html><script>")]))).toEqual({ ok: false, reason: "type" });
  });

  test("takes exactly 4 MB and refuses one byte more", () => {
    expect(checkFile("a.pdf", file(pdf, MAX_BYTES)).ok).toBe(true);
    expect(checkFile("a.pdf", file(pdf, MAX_BYTES + 1))).toEqual({ ok: false, reason: "too-large" });
  });

  test("refuses an empty file", () => {
    expect(checkFile("a.pdf", file([]))).toEqual({ ok: false, reason: "empty" });
  });

  const nameOf = (name: string) => {
    const result = checkFile(name, file(pdf));
    return result.ok ? result.name : null;
  };

  test("keeps no folder, control or text direction character in the name", () => {
    expect(nameOf("C:\\Users\\a\\my\u0000 lease\u202E.pdf")).toBe("my lease.pdf");
    expect(nameOf("../../etc/passwd")).toBe("passwd.pdf");
    expect(nameOf("  \n ")).toBe("file.pdf");
  });

  test("makes the ending match the content", () => {
    expect(nameOf("run.hta")).toBe("run.hta.pdf");
  });

  test("cuts a long name to 120 characters and keeps the ending", () => {
    const name = nameOf(`${"é".repeat(300)}.pdf`)!;
    expect(name).toHaveLength(120);
    expect(name.endsWith("é.pdf")).toBe(true);
  });

  test("does not cut a character in half", () => {
    const name = nameOf(`${"😀".repeat(100)}.pdf`)!;
    expect(name.length).toBeLessThanOrEqual(120);
    expect(name.isWellFormed()).toBe(true);
  });
});
