/** Why a register call failed. */
export type RegisterErrorCode =
  | "invalid"
  | "not-found"
  | "auth"
  | "rate-limited"
  | "unavailable"
  | "timeout";

/** Options for a {@link RegisterError}. */
export interface RegisterErrorOptions {
  /** The HTTP status, when there was one. */
  status?: number;
  /** The register's own error text or code. */
  detail?: string;
  /** For `rate-limited`: how long the register asked us to wait, from Retry-After. */
  retryAfterMs?: number;
  cause?: unknown;
}

/** An error from a business register. `code` says what went wrong. */
export class RegisterError extends Error {
  override name = "RegisterError";
  readonly code: RegisterErrorCode;
  readonly status: number | undefined;
  readonly detail: string | undefined;
  /**
   * For `rate-limited`: how long to wait before trying again, in milliseconds,
   * from the response's Retry-After header. `undefined` when it sent none.
   */
  readonly retryAfterMs: number | undefined;

  constructor(code: RegisterErrorCode, message: string, options: RegisterErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.code = code;
    this.status = options.status;
    this.detail = options.detail;
    this.retryAfterMs = options.retryAfterMs;
  }
}

/** An error from the Australian Business Register. */
export class AbrError extends RegisterError {
  override name = "AbrError";
}

/** An error from the NZBN register. */
export class NzbnError extends RegisterError {
  override name = "NzbnError";
}
