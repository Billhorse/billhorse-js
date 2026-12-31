import type { components, operations } from "./openapi.js";

type Schemas = components["schemas"];
type Query<Operation extends keyof operations> = NonNullable<operations[Operation]["parameters"]["query"]>;

/** Validation report. `valid` is true when no finding has the severity `error`. */
export type Report = Schemas["Report"];
/** One violated rule or notice of a report. */
export type Finding = Schemas["Finding"];
/** Invoice as read by `parse`, with the same shape for every input format. */
export type Invoice = Schemas["Invoice"];
/** One line of an `Invoice`. */
export type InvoiceLine = Schemas["InvoiceLine"];
/** Invoice data that `generate` turns into an e-invoice. Amounts are decimal strings. */
export type InvoiceModel = Schemas["InvoiceModel"];
/** RFC 9457 body of a failed request. */
export type Problem = Schemas["Problem"];

/** Output format of `generate` and `convert`. */
export type Format = NonNullable<Query<"generateInvoice">["format"]>;
/** Language of finding messages. */
export type Language = NonNullable<Query<"validateInvoice">["lang"]>;

/**
 * An e-invoice: the bytes of an XML or PDF file, or XML as text.
 * A string is always the content of the file, never its path.
 */
export type InvoiceFile = string | Uint8Array | ArrayBuffer | Blob;

/** Options every call accepts. */
export interface RequestOptions {
  /** Cancels the call, including waiting retries. */
  signal?: AbortSignal;
  /** Milliseconds one attempt may take. Overrides the value of the client. */
  timeout?: number;
}

/** Option of the calls that count as an invoice. */
export interface IdempotencyOptions {
  /**
   * Makes it safe to repeat the call, e.g. after a timeout. Use a new value for
   * every new call, such as `crypto.randomUUID()`, and the same value to repeat
   * it with the same input and options. Within 24 hours, up to 5 repeats are not
   * counted again. 1 to 255 visible ASCII characters without spaces.
   */
  idempotencyKey?: string;
}

export type ValidateOptions = Query<"validateInvoice"> & RequestOptions;
export type ParseOptions = Query<"parseInvoice"> & RequestOptions & IdempotencyOptions;
export type GenerateOptions = Query<"generateInvoice"> & RequestOptions & IdempotencyOptions;
export type ConvertOptions = Query<"convertInvoice"> & RequestOptions & IdempotencyOptions;

export interface ParseResult {
  invoice: Invoice;
  report: Report;
}

export interface XmlResult {
  /** The e-invoice as XML text. */
  xml: string;
  /**
   * Content of the source the output format has no field for, empty when
   * nothing was left out. See the header `Billhorse-Omitted` in the API reference.
   */
  omitted: OmittedContent[];
}

export interface OmittedContent {
  /** Business group or term, e.g. `BG-DEX-01` for sub invoice lines. */
  field: string;
  count: number;
}
