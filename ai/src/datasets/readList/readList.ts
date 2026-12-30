import { applyFilter, type Dataset, type DatasetFilter, type ExtractedBusiness, fillPlace, type SourceRecipe, sourcesOf } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import type { Progress } from "../../core/progress/progress";
import { applyRecipe, type RecipeContext, type RecipeResult } from "../applyRecipe/applyRecipe";
import { planRecipe } from "../learnRecipe/learnRecipe";
import { readSource, type SourcePage } from "../readSource/readSource";

type Context = RecipeContext & { progress: Progress };

/** A dataset that was never read, or that has changed: the AI plans first, then everything is read with that plan. */
async function planAndRead(source: Dataset, ctx: Context): Promise<RecipeResult> {
  const planned = ctx.progress.recall<SourceRecipe>("plan");
  if (planned) return readWithPlan(source, planned, ctx, []);
  await ctx.log("started", `Looking at ${source.name} to plan how to read it`);
  const pages: (SourcePage | undefined)[] = [];
  for (const one of sourcesOf(source)) {
    const read = await readSource(ctx.fetcher, one, one.url);
    pages.push(read.ok ? read.page : undefined);
  }
  // Nothing opened, so there is nothing to plan. Reading it gives the reason.
  const blank = pages.every((page) => page === undefined);
  if (blank) return { status: "failed", reason: "none of its sources could be opened. Check the web address and the files" };
  const recipe = await planRecipe(source, pages, ctx.runId);
  await ctx.progress.keep("plan", recipe);
  await ctx.log("ok", `Plan: ${recipe.notes || "read every entry"}`);
  return readWithPlan(source, recipe, ctx, pages);
}

async function readWithPlan(source: Dataset, recipe: SourceRecipe, ctx: Context, pages: (SourcePage | undefined)[]): Promise<RecipeResult> {
  let result = await applyRecipe(source, recipe, ctx, pages);
  let used = recipe;
  if (result.status !== "ok" && recipe.mode === "table") {
    // Nobody checks this plan first, so when its columns are wrong the slower way reads the list instead.
    await ctx.log("skipped", "The columns of the plan do not fit, so the AI reads the text instead");
    used = { ...recipe, mode: "ai", requiredFields: ["name"] };
    result = await applyRecipe(source, used, ctx, pages);
  }
  if (result.status === "layout_changed") {
    // The plan did not work, so the next start makes a new one.
    await ctx.progress.forget();
    return { status: "failed", reason: "no businesses were found in it. Describe the list in the prompt and try again" };
  }
  if (result.status === "ok") await backend.updateDataset(source.id, { recipe: used, status: "draft" });
  return result;
}

/** The plan that this run began with counts to its end. Another plan would ask the AI about the same text again. */
async function read(source: Dataset, ctx: Context): Promise<RecipeResult> {
  const { progress } = ctx;
  const known = progress.recall<SourceRecipe>("recipe");
  if (known) return applyRecipe(source, known, ctx);
  if (progress.recall("plan") || !source.recipe || source.status === "broken") return planAndRead(source, ctx);
  await progress.keep("recipe", source.recipe);
  return applyRecipe(source, source.recipe, ctx);
}

/**
 * Step 1. Reads the list and chooses the entries of the wanted place. `problem` says why it is not complete.
 * The entries that were read are still good then: they are paid for and correct.
 */
export async function readList(source: Dataset, filter: DatasetFilter | null, ctx: Context): Promise<{ chosen: ExtractedBusiness[]; problem: string | null }> {
  const { log, progress } = ctx;
  const before = progress.recall<RecipeResult>("records");
  const result = before ?? await read(source, ctx);
  // A list that was not read to the end is read further by the next start.
  if (!before && result.status === "ok" && !result.incomplete) await progress.keep("records", result);
  if (result.status === "failed") return { chosen: [], problem: `Could not read ${source.name}: ${result.reason}` };
  if (result.status === "layout_changed") {
    await progress.forget();
    await backend.updateDataset(source.id, { status: "broken" });
    return { chosen: [], problem: `The layout of ${source.name} has changed. The next start makes a new plan` };
  }

  const leftOut: Record<string, number> = {};
  const chosen = result.records.flatMap((record) => {
    if (!filter) return [fillPlace(record)];
    const { keep, ...rest } = applyFilter(record, filter);
    if (keep) return [keep];
    if ("why" in rest) leftOut[rest.why] = (leftOut[rest.why] ?? 0) + 1;
    return [];
  });
  const reasons = Object.entries(leftOut).map(([why, count]) => `${count} ${why}`).join(", ");
  // The backend and the screens find the end of this step by "leftOut".
  await log("ok", `Read ${result.records.length} records, ${chosen.length} match${reasons && `. Left out: ${reasons}`}`, { detail: { filter, leftOut } });
  const { incomplete } = result;
  if (incomplete) await log("failed", `Not read to the end: ${incomplete}`);
  if (chosen.length > 0) return { chosen, problem: incomplete && `the list was not read to the end: ${incomplete}` };
  return { chosen, problem: incomplete
    ? `No business read so far matches the chosen place, but the list was not read to the end: ${incomplete}`
    : "No business in this dataset matches the chosen place. Try the whole state, or another district" };
}
