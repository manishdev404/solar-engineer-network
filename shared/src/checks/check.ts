import { z } from "zod";
import { httpUrlSchema } from "../common/common";

export const CHECK_NAMES = [
  "official_list", "registration", "address", "reachable", "activity",
] as const;
export const checkNameSchema = z.enum(CHECK_NAMES);
export type CheckName = z.infer<typeof checkNameSchema>;

export const checkInputSchema = z
  .object({
    checkName: checkNameSchema,
    result: z.enum(["pass", "fail", "unknown"]),
    detail: z.string().trim().min(1).max(2000),
    sourceUrl: httpUrlSchema.nullable(),
  })
  .refine((check) => check.result === "unknown" || check.sourceUrl !== null, {
    message: "a pass or fail needs a source link",
    path: ["sourceUrl"],
  });
export type CheckInput = z.infer<typeof checkInputSchema>;

export const handCheckSchema = z.object({
  businessId: z.uuid().nullable(),
  outputType: z.enum(["extraction", "duplicate", "check", "segment"]),
  aiOutput: z.string().min(1).max(5000),
  isCorrect: z.boolean(),
  correctValue: z.string().max(2000).nullable(),
  note: z.string().max(2000).nullable(),
});
