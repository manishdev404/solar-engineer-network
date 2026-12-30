import { AppError } from "../../../core/errors/errors";
import { normalizeGstin, normalizePhone, normalizeWebsite } from "../normalize/normalize";

/** For what a person types. A list with a bad value gives null, but a person is told what is wrong with it. */
const orRefuse = (clean: (value: string | null) => string | null, code: string, message: string) => (value: string | null): string | null => {
  const result = clean(value);
  if (value && !result) throw new AppError(400, code, message);
  return result;
};

export const cleanPhone = orRefuse(normalizePhone, "BAD_PHONE", "Enter a 10-digit phone number.");
export const cleanGstin = orRefuse(normalizeGstin, "BAD_GSTIN", "A GSTIN has 15 letters and digits. Check it, or leave it empty.");
export const cleanWebsite = orRefuse(normalizeWebsite, "BAD_WEBSITE", "Enter a website such as example.in, or leave it empty.");
export const GSTIN_TAKEN = new AppError(409, "GSTIN_TAKEN", "Another company already has this GSTIN. Check the number, or leave it empty.");
