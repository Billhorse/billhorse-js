// Runs against a real API: BILLHORSE_API_KEY=… npm test
// BILLHORSE_BASE_URL selects a self-hosted installation. One run costs 5 request units.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Billhorse } from "billhorse";

const { BILLHORSE_API_KEY, BILLHORSE_BASE_URL } = process.env;
const skip = !BILLHORSE_API_KEY && !BILLHORSE_BASE_URL && "BILLHORSE_API_KEY is not set";
/** @param {string} name */
const example = (name) => readFile(new URL(`../examples/${name}`, import.meta.url));
const client = () => new Billhorse({ baseUrl: BILLHORSE_BASE_URL });

test("validate", { skip }, async () => {
  assert.equal((await client().validate(await example("xrechnung-valid.xml"))).valid, true);

  const report = await client().validate(await example("xrechnung-invalid.xml"), { lang: "de", target: "auto" });
  assert.equal(report.valid, false);
  assert.ok(report.findings.some((finding) => finding.id === "BR-DE-15"));
  assert.ok(report.target);
});

test("parse", { skip }, async () => {
  const { invoice, report } = await client().parse(await example("xrechnung-valid.xml"));
  assert.equal(invoice.number, "RE-2026-0815");
  assert.equal(Number(invoice.totals.grandTotal), 178.5);
  assert.equal(report.valid, true);
  await assert.rejects(client().parse("no invoice"), { status: 422, code: "unparseable" });
});

test("generate and convert", { skip }, async () => {
  const model = JSON.parse((await example("invoice.json")).toString());
  const { xml } = await client().generate(model, { format: "xrechnung" });
  assert.deepEqual((await client().validate(xml)).findings, []);

  const cii = await client().convert(xml, { format: "cii" });
  assert.match(cii.xml, /CrossIndustryInvoice/);
  assert.deepEqual(cii.omitted, []);
  await assert.rejects(client().convert(xml, { format: "fatturapa" }), { status: 422, code: "missing_values" });
});
