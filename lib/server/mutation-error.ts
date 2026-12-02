export class MutationError extends Error {
  constructor(message: string, readonly status: 400 | 409) {
    super(message);
  }
}

export function getMutationError(error: unknown, fallback: string) {
  if (error instanceof MutationError) {
    return { message: error.message, status: error.status };
  }
  return { message: fallback, status: 500 };
}
