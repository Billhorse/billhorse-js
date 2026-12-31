import { BillhorseApiError, BillhorseConnectionError, BillhorseError } from "./errors.js";
import type {
  ConvertOptions,
  GenerateOptions,
  IdempotencyOptions,
  InvoiceFile,
  InvoiceModel,
  OmittedContent,
  ParseOptions,
  ParseResult,
  Report,
  RequestOptions,
  ValidateOptions,
  XmlResult,
} from "./types.js";
import { VERSION } from "./version.js";

export interface BillhorseOptions {
  /**
   * API key from https://console.billhorse.com. Default: the environment
   * variable `BILLHORSE_API_KEY`.
   */
  apiKey?: string;
  /** Address of the API, for self-hosted installations. Default: `https://api.billhorse.com/v1`. */
  baseUrl?: string;
  /** Milliseconds one attempt may take. Default: 60000. */
  timeout?: number;
  /**
   * How often a request is repeated after the API answered 429 or 503, or
   * that the first request with the same `idempotencyKey` is still running.
   * Such answers are not counted. Default: 2.
   */
  maxRetries?: number;
  /** Replacement for the global `fetch`, e.g. for a proxy or for tests. */
  fetch?: typeof fetch;
}

/** Longest pause before a retry. If the API asks for more, the error is thrown instead. */
const MAX_RETRY_DELAY_SECONDS = 60;

/** Client for the Billhorse API. */
export class Billhorse {
  readonly #apiKey: string | undefined;
  readonly #baseUrl: string;
  readonly #timeout: number;
  readonly #maxRetries: number;
  readonly #fetch: typeof fetch;

  constructor(options: BillhorseOptions = {}) {
    this.#apiKey = options.apiKey ?? environment()?.["BILLHORSE_API_KEY"];
    this.#baseUrl = (options.baseUrl ?? "https://api.billhorse.com/v1").replace(/\/+$/, "");
    this.#timeout = options.timeout ?? 60_000;
    this.#maxRetries = options.maxRetries ?? 2;
    this.#fetch = options.fetch ?? ((...args) => globalThis.fetch(...args));
    if (!this.#apiKey && options.baseUrl === undefined) {
      throw new BillhorseError(
        "API key missing. Pass `apiKey` or set BILLHORSE_API_KEY. Keys are free at https://console.billhorse.com.",
      );
    }
  }

  /**
   * Checks an e-invoice and returns the report. Free, does not count.
   *
   * An invalid invoice does not throw, check `valid`.
   */
  async validate(file: InvoiceFile, options: ValidateOptions = {}): Promise<Report> {
    const response = await this.#post("/validate", await toBody(file), "application/octet-stream", options);
    return response.json() as Promise<Report>;
  }

  /**
   * Reads an e-invoice into JSON, with the same shape for every input format,
   * and checks it. Counts as 1 invoice.
   *
   * Throws a `BillhorseApiError` with the code `unparseable` and the `report`
   * if the file is not a readable e-invoice.
   */
  async parse(file: InvoiceFile, options: ParseOptions = {}): Promise<ParseResult> {
    const response = await this.#post("/parse", await toBody(file), "application/octet-stream", options);
    return response.json() as Promise<ParseResult>;
  }

  /**
   * Creates an e-invoice from your data. Counts as 1 invoice.
   *
   * The API does not check the result here. Pass `xml` to `validate`
   * before you send the invoice.
   */
  async generate(invoice: InvoiceModel, options: GenerateOptions = {}): Promise<XmlResult> {
    return toXmlResult(await this.#post("/generate", JSON.stringify(invoice), "application/json", options));
  }

  /** Converts an e-invoice into another format. Counts as 1 invoice. */
  async convert(file: InvoiceFile, options: ConvertOptions = {}): Promise<XmlResult> {
    return toXmlResult(await this.#post("/convert", await toBody(file), "application/octet-stream", options));
  }

  async #post(path: string, body: BodyInit, contentType: string, options: RequestOptions & IdempotencyOptions): Promise<Response> {
    const { signal, timeout = this.#timeout, idempotencyKey, ...query } = options;
    const url = new URL(this.#baseUrl + path);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }

    const headers: Record<string, string> = { "Content-Type": contentType };
    if (this.#apiKey) headers["Authorization"] = `Bearer ${this.#apiKey}`;
    if (idempotencyKey !== undefined) headers["Idempotency-Key"] = idempotencyKey;
    // Browsers would ask the API for permission to send this header.
    if (typeof document === "undefined") headers["User-Agent"] = `billhorse-js/${VERSION}`;

    for (let attempt = 0; ; attempt++) {
      const response = await this.#send(url, { method: "POST", headers, body }, timeout, signal);
      if (response.ok) return response;

      const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
      const delay = retryAfter ?? 2 ** attempt;
      // 409 names a pause only while the first request with the same key is still running.
      const running = response.status === 409 && retryAfter !== undefined;
      const retryable = response.status === 429 || response.status === 503 || running;
      if (!retryable || attempt >= this.#maxRetries || delay > MAX_RETRY_DELAY_SECONDS) {
        throw new BillhorseApiError(response.status, await response.json().catch(() => undefined), retryAfter);
      }
      await sleep(delay * 1000, signal);
    }
  }

  /** One attempt. The body is read here, so that the timeout covers it too. */
  async #send(url: URL, init: RequestInit, timeout: number, signal?: AbortSignal): Promise<Response> {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);
    try {
      const response = await this.#fetch(url, { ...init, signal: controller.signal });
      const body = await response.arrayBuffer();
      return new Response(body, { status: response.status, headers: response.headers });
    } catch (cause) {
      signal?.throwIfAborted();
      const message = timedOut
        ? `The Billhorse API did not answer within ${timeout} ms.`
        : "The Billhorse API could not be reached.";
      throw new BillhorseConnectionError(message, { cause });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
}

function environment(): Record<string, string | undefined> | undefined {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
}

/** Copies the file into a form that can be sent again when a request is repeated. */
async function toBody(file: InvoiceFile): Promise<BodyInit> {
  return file instanceof Blob ? file.arrayBuffer() : (file as BodyInit);
}

async function toXmlResult(response: Response): Promise<XmlResult> {
  return { xml: await response.text(), omitted: parseOmitted(response.headers.get("Billhorse-Omitted")) };
}

/** `BG-DEX-01=13, BG-DEX-09=2` */
function parseOmitted(header: string | null): OmittedContent[] {
  if (!header) return [];
  return header.split(",").map((entry) => {
    const [field = "", count] = entry.trim().split("=");
    return { field, count: Number(count) };
  });
}

function parseRetryAfter(header: string | null): number | undefined {
  const seconds = header ? Number(header) : NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const cancel = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, milliseconds);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}
