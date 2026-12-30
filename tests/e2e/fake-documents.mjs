// The attached-file calls of the stand-in: rows and objects kept in memory. Who may reach them is the database's own tests.
import { randomUUID } from "node:crypto";

const object = "/storage/v1/object/documents";
const signed = "/storage/v1/object/sign/documents/";

/** Undefined when the call is not about files. `body` is the bytes themselves for an upload. */
export function answerDocuments(user, method, path, body, query, objects) {
  // The signed link carries no session, as in the real storage.
  if (method === "GET" && path.startsWith(signed)) {
    const found = objects.get(path.slice(signed.length));
    const name = encodeURIComponent(query.get("download") ?? "file");
    if (!found) return [400, { statusCode: "404", error: "not_found", message: "Object not found" }];
    return [200, found, { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${name}` }];
  }
  if (!user) return;
  if (method === "POST" && path.startsWith(`${object}/`)) {
    objects.set(path.slice(object.length + 1), body);
    return [200, { Key: path.slice("/storage/v1/object/".length) }];
  }
  if (method === "DELETE" && path === object) {
    for (const one of body.prefixes) objects.delete(one);
    return [200, []];
  }
  if (method === "POST" && path.startsWith(signed)) {
    return [200, { signedURL: `/object/sign/documents/${path.slice(signed.length)}?token=made-up` }];
  }

  // A file goes with its item.
  const items = (user.items ?? []).map((item) => item.id);
  const rows = (user.documents = (user.documents ?? []).filter((row) => items.includes(row.item_id)));
  if (path === "/rest/v1/documents") {
    let found = rows;
    for (const column of ["id", "item_id"]) {
      const wanted = query.get(column);
      if (!wanted) continue;
      const list = wanted.replace(/^(eq\.|in\.\()|\)$/g, "").replaceAll('"', "").split(",");
      found = found.filter((row) => list.includes(row[column]));
    }
    return [200, found];
  }
  if (path === "/rest/v1/rpc/reserve_document") {
    if (rows.length >= 10) return [400, { code: "RN015", message: "too many files" }];
    const id = randomUUID();
    rows.push({ id, user_id: user.id, item_id: body.p_item_id, name: body.p_name, type: body.p_type, size: body.p_size, created_at: new Date().toISOString(), stored_at: null });
    return [200, id];
  }
  const mine = rows.find((row) => row.id === body.p_id);
  if (path === "/rest/v1/rpc/document_stored") mine.stored_at = new Date().toISOString();
  else if (path === "/rest/v1/rpc/delete_document") rows.splice(rows.indexOf(mine), 1);
  else if (path !== "/rest/v1/rpc/note_document_download") return;
  return [204];
}
