// Server-only helper. Must only be called from within createServerFn handlers.
// Never import this file from client components directly.

const SERVER_URL = process.env.SERVER_INTERNAL_URL || "http://localhost:3001";

function getSecret(): string {
  const value = process.env.INTERNAL_API_SECRET;
  if (!value) throw new Error("INTERNAL_API_SECRET environment variable is required");
  return value;
}

export async function forwardToServer<T>(
  path: string,
  body: unknown,
  options?: { timeoutMs?: number },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 60_000;

  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": getSecret(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new Error(`Request to ${path} timed out after ${timeoutMs}ms`);
    }
    throw err;
  }

  if (!res.ok) {
    let errorMessage = `Internal API error (status ${res.status})`;
    let errorBody: Record<string, unknown> = {};
    try {
      errorBody = (await res.json()) as Record<string, unknown>;
      const msg = (errorBody.error ?? errorBody.message) as string | undefined;
      if (msg) {
        errorMessage = msg;
      }
    } catch {
      // Response body is not JSON — keep the status-based message
    }
    const err = new Error(errorMessage);
    Object.assign(err, { status: res.status, ...errorBody });
    throw err;
  }

  const json = (await res.json()) as { success: true; data: T };
  return json.data;
}
