import { z } from "zod";
import { httpUrlSchema } from "../common/common";
import { DISTRICTS, STATES } from "../places/places";
import { MAX_FILES, uploadedPath } from "./uploads/uploads";

const columnSchema = z.union([z.number().int().min(0), z.string()]).nullable();

export const RECIPE_FIELDS = [
  "name", "gstin", "phone", "email", "website", "address",
  "district", "state", "registeredState", "pincode",
] as const;
export const recipeFieldSchema = z.enum(RECIPE_FIELDS);
export type RecipeField = z.infer<typeof recipeFieldSchema>;

export const sourceRecipeSchema = z.object({
  kind: z.enum(["html", "pdf", "csv"]),
  mode: z.enum(["table", "ai"]),
  rowSelector: z.string().nullable(),
  /** Our field name -> column index (from 0) or a CSS selector inside the row. */
  columns: z.object({
    name: columnSchema, gstin: columnSchema, phone: columnSchema, email: columnSchema,
    website: columnSchema, address: columnSchema, district: columnSchema, state: columnSchema,
    registeredState: columnSchema, pincode: columnSchema,
  }),
  headerRows: z.number().int().min(0),
  pagination: z.object({ nextSelector: z.string() }).nullable(),
  /** Files that the page links to and that hold the list itself. Older recipes do not have it. */
  files: z.array(z.string()).default([]),
  state: z.string().nullable(),
  requiredFields: z.array(recipeFieldSchema),
  notes: z.string(),
});
export type SourceRecipe = z.infer<typeof sourceRecipeSchema>;

export const datasetSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: httpUrlSchema,
  /** More sources of the same dataset: uploaded files that are read together with `url`. */
  file_urls: z.array(httpUrlSchema).default([]),
  kind: z.enum(["html", "pdf", "csv"]),
  /** Null: all of India, or not known. Every entry has its own address anyway. */
  state: z.string().nullable(),
  department: z.string().nullable().default(null),
  districts: z.array(z.string()),
  hint: z.string().nullable(),
  recipe: sourceRecipeSchema.nullable(),
  status: z.enum(["draft", "ready", "broken"]),
  is_official: z.boolean(),
});
export type Dataset = z.infer<typeof datasetSchema>;

export const newDatasetSchema = z.object({
  name: z.string().trim().min(1).max(200),
  url: httpUrlSchema,
  fileUrls: z.array(httpUrlSchema.refine((url) => uploadedPath(url) !== null, "must be an uploaded file")).max(MAX_FILES).default([]),
  kind: z.enum(["html", "pdf", "csv"]),
  state: z.string().trim().min(1).max(60).nullable(),
  /** Who published the list, for example TGREDCO. */
  department: z.string().trim().min(1).max(120).nullable(),
  districts: z.array(z.string().trim().min(1)).max(50),
  /** The admin's own words: what to collect and what to leave out. */
  prompt: z.string().trim().min(5, "write what to collect from this page").max(1000),
  isOfficial: z.boolean(),
});

/** The prompt that a new list gets. It leaves nothing out, so clean tables can be read without AI. */
export const COLLECT_ALL = "Collect every company in the list with all the details that are given.";

/** How many records a test reads before a person decides if the dataset is correct. */
export const SAMPLE_SIZES = [10, 15, 20] as const;
export const testDatasetSchema = z.object({
  prompt: z.string().trim().min(5, "write what to collect from this page").max(1000),
  sampleSize: z.number().int().min(10).max(20),
});

/** Which records to keep when the whole dataset is run. Null means "all". */
export const datasetFilterSchema = z
  .object({
    state: z.enum(STATES),
    district: z.string().nullable(),
    pincode: z.string().regex(/^[1-9]\d{5}$/, "must be 6 digits").nullable(),
  })
  .refine((filter) => filter.district === null || DISTRICTS[filter.state].includes(filter.district), {
    message: "is not in this state", path: ["district"],
  });
export type DatasetFilter = z.infer<typeof datasetFilterSchema>;

/** Null means every business in the dataset, wherever it is. */
export const runDatasetSchema = z.object({ filter: datasetFilterSchema.nullable() });

/** What a run has read. When one of these is different later, its result no longer belongs to the list. */
export const sourceMarkSchema = z.object({
  url: z.string(), files: z.array(z.string()), prompt: z.string().nullable(),
  /** The page had another layout than the plan for reading it. */
  broken: z.boolean(),
});
export type SourceMark = z.infer<typeof sourceMarkSchema>;

/** Where a run of a list goes on. All of it is missing for a new run. */
export const listStartSchema = z.object({
  /** Goes up when the run starts again without its saved progress, so that the older progress is never mixed in. */
  part: z.number().int().min(0).optional(),
  /** The log proves that every company was saved. Only used when there is no saved progress. */
  saved: z.boolean().optional(),
  /** Only steps 3 to 5, for the companies that still miss something. */
  missing: z.boolean().optional(),
});

/** Kept with the run, so that it can be continued. */
export const datasetJobSchema = runDatasetSchema.extend({
  datasetId: z.uuid(), source: sourceMarkSchema.optional(), ...listStartSchema.shape,
});
export type DatasetJob = z.infer<typeof datasetJobSchema>;

/** What the backend sends to the AI service. */
export const startDatasetSchema = runDatasetSchema.extend({ runId: z.uuid(), source: datasetSchema, ...listStartSchema.shape });
export type StartDataset = z.infer<typeof startDatasetSchema>;
