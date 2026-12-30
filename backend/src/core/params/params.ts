import type { Request } from "express";
import { z } from "zod";
import { AppError } from "../errors/errors";

/** A malformed id is simply "not found", not a database error. */
export function idParam(req: Request, name = "id"): string {
  const parsed = z.uuid().safeParse(req.params[name]);
  if (!parsed.success) throw new AppError(404, "NOT_FOUND", "Not found.");
  return parsed.data;
}

/** "id/name" of an uploaded file. The strict name keeps "../" and similar out of the storage path. */
export function filePath(params: unknown): string {
  const { id, name } = z.object({ id: z.uuid(), name: z.string().regex(/^[A-Za-z0-9][\w.-]{0,119}$/) }).parse(params);
  return `${id}/${name}`;
}
