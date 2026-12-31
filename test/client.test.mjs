import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Billhorse, BillhorseApiError, BillhorseConnectionError, BillhorseError } from "billhorse";

/**
 * A client whose requests are answered by `answers`, one after the other.
 * @param {(() => Response | Promise<Response>)[]} answers
 * @param {import("billhorse").BillhorseOptions} [options]
 */
function setup(answers, options) {
  /** @type {{ url: URL, method: string | undefined, headers: Headers, body: string }[]} */
  const requests = [];
  const client = new Billhorse({
    apiKey: "test-key",
    fetch: async (input, init) => {
      requests.push({
        url: new URL(String(input)),
        method: init?.method,
        headers: new Headers(init?.headers),
        body: await new Response(init?.body).text(),
      });
      const answer = answers.shift();
      assert.ok(answer, "unexpected request");
      init?.signal?.throwIfAborted();
      return answer();
    },
    ...options,
  });
  return { client, requests };
}

/** @param {unknown} body @param {ResponseInit} [init] */
const json = (body, init) => () => Response.json(body, init);
/** @param {string} title @param {number} status @param {Record<string, string>} [headers] */
const problem = (title, status, headers = {}) => json({ title, status, detail: "Why." }, { status, headers });

const report = { valid: true, findings: [] };

test("validate sends the file and its options", async () => {
  const { client, requests } = setup([json(report)]);
  assert.deepEqual(await client.validate("<Invoice/>", { lang: "de", vida: true, target: undefined }), report);

  const [request] = requests;
  assert.ok(request);
  assert.equal(request.url.href, "https://api.billhorse.com/v1/validate?lang=de&vida=true");
  assert.equal(request.method, "POST");
  assert.equal(request.body, "<Invoice/>");
  assert.equal(request.headers.get("authorization"), "Bearer test-key");
  assert.equal(request.headers.get("content-type"), "application/octet-stream");
});

test("the user agent names the version of the package", async () => {
  const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const { client, requests } = setup([json(report)]);
  await client.validate("x");
  assert.equal(requests[0]?.headers.get("user-agent"), `billhorse-js/${version}`);
});

test("every kind of file is sent unchanged", async () => {
  const bytes = new TextEncoder().encode("Käufer");
  const padded = new Uint8Array([0, ...bytes, 0]);
  const files = [
    "Käufer",
    bytes,
    Buffer.from(bytes),
    padded.subarray(1, -1),
    bytes.buffer,
    new Blob([bytes]),
  ];
  for (const file of files) {
    const { client, requests } = setup([json(report)]);
    await client.validate(file);
    assert.equal(requests[0]?.body, "Käufer");
  }
});

test("generate sends JSON and returns XML", async () => {
  const { client, requests } = setup([() => new Response("<xml/>")]);
  const invoice = JSON.parse(await readFile(new URL("../examples/invoice.json", import.meta.url), "utf8"));
  assert.deepEqual(await client.generate(invoice, { format: "xrechnung" }), { xml: "<xml/>", omitted: [] });
  assert.equal(requests[0]?.url.search, "?format=xrechnung");
  assert.equal(requests[0]?.headers.get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(requests[0]?.body ?? ""), invoice);
});

test("convert reports content the format cannot hold", async () => {
  const headers = { "Billhorse-Omitted": "BG-DEX-01=13, BG-DEX-09=2" };
  const { client } = setup([() => new Response("<xml/>", { headers })]);
  const { omitted } = await client.convert("<Invoice/>", { format: "cii" });
  assert.deepEqual(omitted, [
    { field: "BG-DEX-01", count: 13 },
    { field: "BG-DEX-09", count: 2 },
  ]);
});

test("a refused request throws the problem", async () => {
  const { client, requests } = setup([problem("quota_exceeded", 402)]);
  await assert.rejects(client.parse("x"), (error) => {
    assert.ok(error instanceof BillhorseApiError && error instanceof BillhorseError);
    assert.equal(error.status, 402);
    assert.equal(error.code, "quota_exceeded");
    assert.equal(error.message, "quota_exceeded: Why.");
    return true;
  });
  assert.equal(requests.length, 1);
});

test("an unreadable file throws the report", async () => {
  const unreadable = { valid: false, findings: [{ id: "BH-XML-01", severity: "error", message: "Not XML." }] };
  const { client } = setup([json({ report: unreadable }, { status: 422 })]);
  await assert.rejects(client.parse("x"), {
    name: "BillhorseApiError",
    code: "unparseable",
    message: "unparseable: Not XML.",
    report: unreadable,
  });
});

test("an answer without JSON still throws an API error", async () => {
  const { client } = setup([() => new Response("Bad gateway", { status: 502 })]);
  await assert.rejects(client.validate("x"), { code: "http_502", status: 502 });
});

test("429 and 503 are repeated", async () => {
  const wait = { "Retry-After": "0" };
  const { client, requests } = setup([problem("rate_limited", 429, wait), problem("busy", 503, wait), json(report)]);
  assert.deepEqual(await client.validate(new Blob(["x"])), report);
  assert.deepEqual(requests.map((request) => request.body), ["x", "x", "x"]);
});

test("the idempotency key is sent as a header, also when the request is repeated", async () => {
  const wait = { "Retry-After": "0" };
  const xml = () => new Response("<xml/>");
  const { client, requests } = setup([
    problem("rate_limited", 429, wait),
    problem("idempotency_in_progress", 409, wait),
    xml,
    json({ invoice: {}, report }),
    xml,
  ]);
  await client.convert("x", { format: "cii", idempotencyKey: "key-1" });
  await client.parse("x", { idempotencyKey: "key-2" });
  await client.generate(/** @type {any} */ ({}));
  assert.deepEqual(
    requests.map(({ url, headers }) => [url.pathname + url.search, headers.get("idempotency-key")]),
    [
      ["/v1/convert?format=cii", "key-1"],
      ["/v1/convert?format=cii", "key-1"],
      ["/v1/convert?format=cii", "key-1"],
      ["/v1/parse", "key-2"],
      ["/v1/generate", null],
    ],
  );
});

test("a used up idempotency key is not repeated", async () => {
  const { client, requests } = setup([problem("idempotency_replays_exhausted", 409)]);
  await assert.rejects(client.parse("x", { idempotencyKey: "key" }), { code: "idempotency_replays_exhausted", status: 409 });
  assert.equal(requests.length, 1);
});

test("retries end after maxRetries or when the pause is too long", async () => {
  const none = setup([problem("rate_limited", 429, { "Retry-After": "7" })], { maxRetries: 0 });
  await assert.rejects(none.client.validate("x"), { code: "rate_limited", retryAfter: 7 });
  const long = setup([problem("rate_limited", 429, { "Retry-After": "3600" })]);
  await assert.rejects(long.client.validate("x"), { code: "rate_limited", retryAfter: 3600 });
});

test("a network failure throws a connection error and is not repeated", async () => {
  const cause = new TypeError("fetch failed");
  const { client, requests } = setup([() => Promise.reject(cause)]);
  await assert.rejects(client.validate("x"), (error) => {
    assert.ok(error instanceof BillhorseConnectionError);
    assert.equal(error.cause, cause);
    return true;
  });
  assert.equal(requests.length, 1);
});

/** @type {typeof fetch} */
const neverAnswers = (_, init) =>
  new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));

test("a slow answer runs into the timeout", async () => {
  const client = new Billhorse({ apiKey: "key", fetch: neverAnswers, timeout: 5 });
  const keepAlive = setTimeout(() => {}, 1000);
  await assert.rejects(client.validate("x"), { name: "BillhorseConnectionError", message: /within 5 ms/ });
  clearTimeout(keepAlive);
});

test("the signal cancels the request and the pause before a retry", async () => {
  const reason = new Error("stop");
  const running = new AbortController();
  const client = new Billhorse({ apiKey: "key", fetch: neverAnswers });
  setTimeout(() => running.abort(reason), 5);
  await assert.rejects(client.validate("x", { signal: running.signal }), reason);
  await assert.rejects(client.validate("x", { signal: AbortSignal.abort(reason) }), reason);

  const waiting = new AbortController();
  const limited = setup([problem("rate_limited", 429, { "Retry-After": "30" })]);
  setTimeout(() => waiting.abort(reason), 20);
  await assert.rejects(limited.client.validate("x", { signal: waiting.signal }), reason);
});

test("the key comes from the environment and is required for the hosted API", async (t) => {
  const before = process.env.BILLHORSE_API_KEY;
  t.after(() => {
    if (before === undefined) delete process.env.BILLHORSE_API_KEY;
    else process.env.BILLHORSE_API_KEY = before;
  });
  process.env.BILLHORSE_API_KEY = "from-environment";
  const { client, requests } = setup([json(report)], { apiKey: undefined });
  await client.validate("x");
  assert.equal(requests[0]?.headers.get("authorization"), "Bearer from-environment");

  delete process.env.BILLHORSE_API_KEY;
  assert.throws(() => new Billhorse(), BillhorseError);
  const hosted = setup([json(report)], { apiKey: undefined, baseUrl: "http://localhost:8080/v1/" });
  await hosted.client.validate("x");
  assert.equal(hosted.requests[0]?.url.href, "http://localhost:8080/v1/validate");
  assert.equal(hosted.requests[0]?.headers.has("authorization"), false);
});

test("the package can be loaded with require", () => {
  const commonjs = createRequire(import.meta.url)("billhorse");
  assert.equal(typeof commonjs.Billhorse, "function");
});
