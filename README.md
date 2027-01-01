# Billhorse for JavaScript and TypeScript

Validate, parse, generate and convert e-invoices from Node.js. This is the official SDK for the [Billhorse API](https://billhorse.com/docs/).

- **Formats:** XRechnung, ZUGFeRD / Factur-X, Peppol BIS Billing 3.0, EN 16931 in UBL and CII, NLCIUS (Netherlands), CIUS-RO for RO e-Factura (Romania), HR-CIUS (Croatia), FatturaPA (Italy), FA(3) for KSeF (Poland) and Facturae (Spain)
- **Typed:** all types are generated from the [OpenAPI contract](https://billhorse.com/docs/openapi.yaml) of the API
- **Small:** no dependencies, ES modules and CommonJS

## Install

```bash
npm install billhorse
```

You need Node.js 20 or later and an API key. Keys are free at [console.billhorse.com](https://console.billhorse.com), no credit card required.

```bash
export BILLHORSE_API_KEY=your-key
```

## Validate an e-invoice

```js
import { readFile } from "node:fs/promises";
import { Billhorse } from "billhorse";

const billhorse = new Billhorse(); // reads BILLHORSE_API_KEY

const report = await billhorse.validate(await readFile("invoice.xml"));

if (!report.valid) {
  for (const { id, severity, message } of report.findings) {
    console.log(severity, id, message);
  }
}
```

The file can be XML or a ZUGFeRD / Factur-X PDF. Pass its content as `Uint8Array`, `Buffer`, `ArrayBuffer`, `Blob` or, for XML, as a string. A string is never treated as a path.

An invalid invoice is a normal result, not an exception. Every rule is explained at `https://billhorse.com/en/rules/<id>/`, for example [BR-DE-15](https://billhorse.com/en/rules/br-de-15/).

| Option | Meaning |
|---|---|
| `lang` | Language of the messages: `en` (default), `de`, `fr`, `it`, `es`, `pl`, `nl`, `sk` |
| `target` | What the recipient expects: a country (`"BE"`), a format (`"peppol"`) or `"auto"` for the country of the buyer. The answer is in `report.target` |
| `vida` | `true` adds a preview of the EU rules from July 2030 as `report.vida` |
| `peppol` | `"next"` checks Peppol invoices against the next Peppol release, which becomes mandatory on 22 February 2027. Default: `"current"` |

## Parse an e-invoice into JSON

```js
const { invoice, report } = await billhorse.parse(await readFile("invoice.pdf"));

console.log(invoice.number, invoice.seller.name, invoice.totals.grandTotal);
```

`invoice` has the same shape for every input format. Amounts are decimal strings, so nothing gets lost to floating point. `parse` takes the same options as `validate`.

## Generate an e-invoice

```js
const { xml } = await billhorse.generate(
  {
    number: "RE-2026-001",
    issueDate: "2026-01-15",
    dueDate: "2026-02-14",
    typeCode: "380",
    currency: "EUR",
    buyerReference: "04011000-12345-34",
    seller: {
      name: "Muster Verkäufer GmbH",
      vatId: "DE123456789",
      address: { line1: "Hauptstraße 1", city: "Berlin", postcode: "10115", country: "DE" },
      contact: { name: "Erika Muster", phone: "+49 30 1234567", email: "billing@example.com" },
      electronicAddress: ["billing@example.com", "EM"],
    },
    buyer: {
      name: "Käufer AG",
      address: { line1: "Marktplatz 5", city: "München", postcode: "80331", country: "DE" },
      electronicAddress: ["invoices@example.org", "EM"],
    },
    deliveryDate: "2026-01-10",
    lines: [
      {
        id: "1",
        name: "Consulting",
        quantity: "10",
        unitCode: "HUR",
        netPrice: "100.00",
        lineAmount: "1000.00",
        vatCategory: "S",
        vatRate: "19",
      },
    ],
    vat: [{ category: "S", rate: "19", taxable: "1000.00", tax: "190.00" }],
    totals: {
      lineTotal: "1000.00",
      taxBasis: "1000.00",
      taxTotal: "190.00",
      grandTotal: "1190.00",
      due: "1190.00",
    },
    payment: { typeCode: "58", iban: "DE89370400440532013000" },
  },
  { format: "xrechnung" },
);

const report = await billhorse.validate(xml);
```

`generate` writes what you pass and does not check it. Validate the result before you send it, validation costs nothing.

| `format` | Result |
|---|---|
| `cii` (default) | UN/CEFACT CII, the syntax inside ZUGFeRD / Factur-X |
| `ubl` | OASIS UBL |
| `peppol` | Peppol BIS Billing 3.0 |
| `xrechnung` | XRechnung 3.0 (UBL) |
| `xrechnung4` | Preview of XRechnung 4.0, not in force yet |
| `nlcius` | SI-UBL 2.0 (Netherlands) |
| `cius-ro` | CIUS-RO for RO e-Factura (Romania), see [below](#romania-and-croatia) |
| `hr-cius` | HR-CIUS 2025 with extension (Croatia), see [below](#romania-and-croatia) |
| `fatturapa` | FatturaPA (Italy), needs `regimeFiscale` |
| `fa3` | FA(3) for KSeF (Poland), needs `exchangeRate` for foreign currencies |
| `facturae` | Facturae 3.2.2 (Spain), unsigned |

The [API reference](https://billhorse.com/docs/api/) describes every field and the further options of the national formats.

With a test key (`bh_test_…`), every generated or converted invoice contains a note that it is only a test. Use a live key for real invoices.

### Romania and Croatia

Both countries require data that other formats do not have. Add it to the invoice:

```js
// Romania: the county of both parties, for Bucharest the sector as city
const romanian = {
  ...invoice,
  seller: { ...invoice.seller, address: { line1: "Strada Exemplu 1", city: "Cluj-Napoca", postcode: "400001", subdivision: "RO-CJ", country: "RO" } },
  buyer: { ...invoice.buyer, address: { line1: "Strada Model 5", city: "SECTOR1", postcode: "010011", subdivision: "RO-B", country: "RO" } },
};
await billhorse.generate(romanian, { format: "cius-ro" });

// Croatia: who issued the invoice and when, and a KPD product code for the lines
// (here `invoice` already has a Croatian seller and buyer)
const croatian = {
  ...invoice,
  croatia: { operatorName: "Operater 1", operatorId: "11111111119", issueTime: "10:30:00", kpdCode: "62.20.20" },
};
await billhorse.generate(croatian, { format: "hr-cius" });
```

The Croatian values can also be passed as options, which is how `convert` takes them. Options become part of the URL, so with `generate` put the `operatorId` into the invoice as shown.

Romanian invoices in a foreign currency also need the option `exchangeRate`. If something is missing, `validate` names it. Details: [Romania](https://billhorse.com/en/e-invoicing-romania/), [Croatia](https://billhorse.com/en/e-invoicing-croatia/).

## Convert between formats

```js
const { xml, omitted } = await billhorse.convert(await readFile("invoice.xml"), { format: "peppol" });
```

`convert` takes the same options as `generate`. `omitted` lists content of the source that the new format has no field for. It is empty if nothing was left out.

## Errors

```js
import { BillhorseApiError } from "billhorse";

try {
  await billhorse.parse(file);
} catch (error) {
  if (error instanceof BillhorseApiError && error.code === "unparseable") {
    console.log(error.report?.findings); // why the file is not a readable e-invoice
  } else {
    throw error;
  }
}
```

| Class | When |
|---|---|
| `BillhorseApiError` | The API refused the request. `status`, `code`, `detail`, `retryAfter` and, for `parse`, `report` say why. All codes are in the [error guide](https://billhorse.com/docs/errors/) |
| `BillhorseConnectionError` | The API could not be reached or did not answer in time |
| `BillhorseError` | Base class of both, also thrown if the API key is missing |

Requests that were answered with 429 or 503 are repeated up to two times, after the pause the API asks for.

## Repeat a call safely

After a timeout or a lost connection you cannot know whether the API already counted the call. Pass an `idempotencyKey` to `parse`, `generate` or `convert`, and repeating the call does not count it again:

```js
import { randomUUID } from "node:crypto";
import { BillhorseConnectionError } from "billhorse";

const options = { format: "xrechnung", idempotencyKey: randomUUID() };
let result;
try {
  result = await billhorse.generate(invoice, options);
} catch (error) {
  if (!(error instanceof BillhorseConnectionError)) throw error;
  result = await billhorse.generate(invoice, options); // same key, same input
}
```

- Use a new key for every new call. The same key with other input or options throws `idempotency_key_reused`.
- A key covers up to 5 repeats within 24 hours. After 5 repeats the API answers `idempotency_replays_exhausted`.
- If the first request is still running, the SDK waits and asks again, up to `maxRetries` times. After that it throws `idempotency_in_progress`.
- Billhorse does not store the result but works it out again.
- Self-hosted installations ignore the key.

## Settings

```js
const billhorse = new Billhorse({
  apiKey: "…", // default: BILLHORSE_API_KEY
  baseUrl: "https://billhorse.example.com/v1", // for self-hosted installations
  timeout: 30_000, // milliseconds per attempt, default 60000
  maxRetries: 0, // default 2
});

await billhorse.validate(file, { signal: AbortSignal.timeout(5_000) });
```

Keep the key on your server. In a browser, everyone could read it.

## Cost and privacy

`validate` is free. `parse`, `generate` and `convert` count as 1 invoice each. See the [plans](https://billhorse.com/en/pricing/) for what is included.

These four calls process invoices in memory only. Billhorse neither stores nor logs them. See [privacy and hosting](https://billhorse.com/en/trust/).

## Examples

The folder [examples](examples) contains a script for each call and sample invoices. In a clone of this repository:

```bash
npm install
npm run build
node examples/validate.mjs examples/xrechnung-invalid.xml
```

## Development

```bash
npm test                 # build, type check and tests, without network access
npm run update-openapi   # load the current API contract and generate the types again
```

With `BILLHORSE_API_KEY` set, `npm test` also runs against the API and counts 7 invoices. Use a test key (`bh_test_…`), it does not use up your plan.

Questions or problems? Open an [issue](https://github.com/billhorse/billhorse-js/issues) or write to [hello@billhorse.com](mailto:hello@billhorse.com). Please do not attach real invoices to an issue.

## License

[MIT](LICENSE). It covers this SDK. The API is a separate service with its own [terms](https://billhorse.com/en/terms/).
