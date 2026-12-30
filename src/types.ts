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

export type ValidateOptions = Query<"validateInvoice"> & RequestOptions;
export type ParseOptions = Query<"parseInvoice"> & RequestOptions;
export type GenerateOptions = Query<"generateInvoice"> & RequestOptions;
export type ConvertOptions = Query<"convertInvoice"> & RequestOptions;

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
