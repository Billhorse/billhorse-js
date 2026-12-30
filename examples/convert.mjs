// node examples/convert.mjs examples/xrechnung-valid.xml > invoice-cii.xml
import { readFile } from "node:fs/promises";
import { Billhorse } from "billhorse";

const billhorse = new Billhorse();
const file = process.argv[2] ?? "examples/xrechnung-valid.xml";

const { xml, omitted } = await billhorse.convert(await readFile(file), { format: "cii" });

for (const { field, count } of omitted) {
  console.error(`Not part of the result: ${field} (${count})`);
}
console.log(xml);
