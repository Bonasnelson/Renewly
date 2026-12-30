import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, test } from "node:test";

// Stands in for the Supabase CLI, which the check starts to serve the function.
const bin = mkdtempSync(join(tmpdir(), "function-check-"));
writeFileSync(join(bin, "supabase"), "#!/usr/bin/env bash\necho 'made-up serve log'\n");
chmodSync(join(bin, "supabase"), 0o755);

/** Runs the check against a server that gives these answers in turn, then repeats the last. */
async function check(...answers) {
  const methods = [];
  const server = createServer((request, response) => {
    methods.push(request.method);
    const [status, body] = answers[Math.min(methods.length, answers.length) - 1];
    response.writeHead(status).end(body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  after(() => server.close());
  const env = { ...process.env, TRIES: "3", PAUSE: "0" };
  // Windows spells it "Path".
  const path = Object.keys(env).find((name) => name.toUpperCase() === "PATH");
  env[path] = `${bin}${delimiter}${env[path]}`;
  return new Promise((done) =>
    execFile("bash", ["scripts/function-check.sh", `http://127.0.0.1:${server.address().port}/`], { env }, (error, stdout) =>
      done({ code: error ? error.code : 0, stdout, methods }),
    ),
  );
}

test("passes when the function itself refuses a call without the secret", async () => {
  const { code, methods } = await check([401]);
  assert.equal(code, 0);
  assert.deepEqual(methods, ["POST"]);
});

test("waits for a function that is still starting", async () => {
  assert.equal((await check([503, "starting"], [401])).code, 0);
});

test("fails for a function that cannot start, and shows the serve log", async () => {
  const { code, stdout } = await check([503, '{"code":"BOOT_ERROR"}']);
  assert.equal(code, 1);
  assert.match(stdout, /ERROR: send-push answered 503.*BOOT_ERROR/);
  assert.match(stdout, /made-up serve log/);
});

test("fails when the gateway refuses the call before the function runs", async () => {
  assert.equal((await check([401, '{"msg":"Missing authorization header"}'])).code, 1);
});

test("fails when a call without the secret is accepted", async () => {
  assert.equal((await check([200, '{"handled":0}'])).code, 1);
});
