import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { BRAND, EMAIL_FOOTER } from "@testabc/shared";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const files = (folder: string): string[] => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile() && !/node_modules|\.next/.test(file.parentPath)).map((file) => join(file.parentPath, file.name));

it("speaks for the made-up company everywhere, and says so in every email", () => {
  const code = ["shared/src", "backend/src", "ai/src", "ui/app", "ui/features", "ui/components", "ui/lib"].flatMap(files);
  expect(code.length).toBeGreaterThan(100);
  expect(code.filter((file) => /claro/i.test(readFileSync(file, "utf8")))).toEqual([]);
  expect(EMAIL_FOOTER).toContain(BRAND.notice);
});
