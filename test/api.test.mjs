// Runs against a real API: BILLHORSE_API_KEY=… npm test
// BILLHORSE_BASE_URL selects a self-hosted installation. One run counts 7 invoices.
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

test("generate for Romania and Croatia", { skip }, async () => {
  /** @type {import("billhorse").InvoiceModel} */
  const model = JSON.parse((await example("invoice.json")).toString());

  const romanian = await client().generate(
    {
      ...model,
      currency: "RON",
      seller: {
        ...model.seller,
        vatId: "RO18547290",
        address: { line1: "Strada Exemplu 1", city: "Cluj-Napoca", postcode: "400001", subdivision: "RO-CJ", country: "RO" },
      },
      buyer: {
        ...model.buyer,
        vatId: "RO14399840",
        address: { line1: "Strada Model 5", city: "SECTOR1", postcode: "010011", subdivision: "RO-B", country: "RO" },
      },
    },
    { format: "cius-ro" },
  );
  const romanianReport = await client().validate(romanian.xml);
  assert.equal(romanianReport.profile.ciusRo, true);
  assert.deepEqual(romanianReport.findings, []);

  const croatian = await client().generate(
    {
      ...model,
      seller: {
        ...model.seller,
        vatId: "HR11111111119",
        address: { line1: "Ulica 1", city: "Zagreb", postcode: "10000", country: "HR" },
        electronicAddress: ["11111111119", "9934"],
      },
      buyer: {
        ...model.buyer,
        vatId: "HR22222222226",
        address: { line1: "Ulica 2", city: "Split", postcode: "21000", country: "HR" },
        electronicAddress: ["22222222226", "9934"],
      },
      lines: model.lines.map((line) => ({ ...line, vatRate: "25" })),
      vat: [{ category: "S", rate: "25", taxable: "1000.00", tax: "250.00" }],
      totals: { ...model.totals, taxTotal: "250.00", grandTotal: "1250.00", due: "1250.00" },
      payment: { typeCode: "30", iban: "HR1210010051863000160" },
      croatia: { operatorName: "Operater 1", operatorId: "11111111119", issueTime: "10:30:00", kpdCode: "62.20.20" },
    },
    { format: "hr-cius" },
  );
  const croatianReport = await client().validate(croatian.xml);
  assert.equal(croatianReport.profile.hrCius, true);
  assert.deepEqual(croatianReport.findings, []);
});
