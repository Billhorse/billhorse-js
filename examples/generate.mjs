// node examples/generate.mjs > invoice.xml
import { readFile } from "node:fs/promises";
import { Billhorse } from "billhorse";

const billhorse = new Billhorse();
/** @type {import("billhorse").InvoiceModel} */
const invoice = JSON.parse(await readFile(new URL("invoice.json", import.meta.url), "utf8"));

const { xml } = await billhorse.generate(invoice, { format: "xrechnung" });

const report = await billhorse.validate(xml);
if (!report.valid) {
  console.error(report.findings);
  process.exit(1);
}
console.log(xml);
