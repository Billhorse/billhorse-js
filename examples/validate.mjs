// node examples/validate.mjs examples/xrechnung-invalid.xml
import { readFile } from "node:fs/promises";
import { Billhorse } from "billhorse";

const billhorse = new Billhorse();
const file = process.argv[2] ?? "examples/xrechnung-invalid.xml";

const report = await billhorse.validate(await readFile(file), { lang: "en" });

console.log(`${file}: ${report.valid ? "valid" : "invalid"} (${report.profile.label})`);
for (const finding of report.findings) {
  console.log(`${finding.severity}  ${finding.id}  ${finding.message}`);
}
