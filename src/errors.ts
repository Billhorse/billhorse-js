import type { Problem, Report } from "./types.js";

/** Base class of all errors of this package. */
export class BillhorseError extends Error {
  override name = "BillhorseError";
}

/** The API could not be reached, or did not answer in time. */
export class BillhorseConnectionError extends BillhorseError {
  override name = "BillhorseConnectionError";
}

/** The API refused the request. An invalid invoice is not an error, see `Report.valid`. */
export class BillhorseApiError extends BillhorseError {
  override name = "BillhorseApiError";
  /** HTTP status code. */
  readonly status: number;
  /** Stable error code, e.g. `unauthorized`, `quota_exceeded` or `missing_values`. */
  readonly code: string;
  /** Explanation in English. May change, use `code` in your program. */
  readonly detail: string | undefined;
  /** Why the file could not be read. Only for the code `unparseable` of `parse`. */
  readonly report: Report | undefined;
  /** Seconds to wait before the next request, if the API named them. */
  readonly retryAfter: number | undefined;

  constructor(status: number, body: unknown, retryAfter?: number) {
    const { title, detail, report } = (
      typeof body === "object" && body !== null ? body : {}
    ) as Partial<Problem> & { report?: Report };
    // `/parse` answers unreadable files with the report instead of a problem.
    const code = title ?? (report ? "unparseable" : `http_${status}`);
    const reason = detail ?? report?.findings[0]?.message;
    super(reason ? `${code}: ${reason}` : `${code} (HTTP ${status})`);
    this.status = status;
    this.code = code;
    this.detail = reason;
    this.report = report;
    this.retryAfter = retryAfter;
  }
}
