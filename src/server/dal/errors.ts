import "server-only";

export type Problem = "not_found" | "last_owner" | "invite_invalid" | "photo_exists";

/**
 * "Not allowed" and "doesn't exist" are the same problem on purpose, so
 * nobody can probe for things they aren't meant to know about.
 */
export class AppError extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

/** Turn errors raised by our SQL functions into AppErrors; rethrow the rest. */
export async function translate<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    const message = cause instanceof Error ? cause.message : "";
    if (message === "not_allowed") throw new AppError("not_found");
    if (message === "last_owner" || message === "invite_invalid") throw new AppError(message);
    throw error;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function checkId(...ids: unknown[]) {
  if (!ids.every((id) => typeof id === "string" && UUID.test(id))) throw new AppError("not_found");
}
