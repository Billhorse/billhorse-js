// node examples/parse.mjs examples/xrechnung-valid.xml
import { readFile } from "node:fs/promises";
import { Billhorse } from "billhorse";

const billhorse = new Billhorse();
const file = process.argv[2] ?? "examples/xrechnung-valid.xml";

const { invoice, report } = await billhorse.parse(await readFile(file));

console.log(`Invoice ${invoice.number} from ${invoice.seller.name}, ${invoice.issueDate}`);
for (const line of invoice.lines) {
  console.log(`${line.quantity} x ${line.name}: ${line.net} ${invoice.currency}`);
}
console.log(`Total ${invoice.totals.grandTotal} ${invoice.currency}, ${report.valid ? "valid" : "invalid"}`);
