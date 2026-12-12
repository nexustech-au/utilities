/** Why a register call failed. */
export type RegisterErrorCode = "invalid" | "not-found" | "auth" | "unavailable" | "timeout";

/** Options for a {@link RegisterError}. */
export interface RegisterErrorOptions {
  /** The HTTP status, when there was one. */
  status?: number;
  /** The register's own error text or code. */
  detail?: string;
  cause?: unknown;
}

/** An error from a business register. `code` says what went wrong. */
export class RegisterError extends Error {
  override name = "RegisterError";
  readonly code: RegisterErrorCode;
  readonly status: number | undefined;
  readonly detail: string | undefined;

  constructor(code: RegisterErrorCode, message: string, options: RegisterErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.code = code;
    this.status = options.status;
    this.detail = options.detail;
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
