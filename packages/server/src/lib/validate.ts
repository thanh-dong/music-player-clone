import type { Context } from "hono";
import type { ZodSchema } from "zod";

export async function validate<T>(
  schema: ZodSchema<T>,
  c: Context,
): Promise<[T, null] | [null, Response]> {
  const body = await c.req.json();
  const result = schema.safeParse(body);
  if (!result.success) {
    return [null, c.json({ success: false, error: result.error.issues[0].message }, 400)];
  }
  return [result.data, null];
}

export function validateBody<T>(
  schema: ZodSchema<T>,
  body: unknown,
  c: Context,
): [T, null] | [null, Response] {
  const result = schema.safeParse(body);
  if (!result.success) {
    return [null, c.json({ success: false, error: result.error.issues[0].message }, 400)];
  }
  return [result.data, null];
}
