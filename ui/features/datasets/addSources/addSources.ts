import { COLLECT_ALL, MAX_FILES, MAX_UPLOAD_MB, newDatasetSchema, uploadKind } from "@testabc/shared";
import { api } from "@/lib/api/api";
import { parseForm } from "@/lib/parseForm/parseForm";

export const EMPTY_LIST = {
  name: "", department: "", state: "", isOfficial: "yes", url: "", kind: "html",
  prompt: COLLECT_ALL,
};
export type ListDraft = typeof EMPTY_LIST;

/** Adds one dataset and starts reading all of it into the leads. Web address and files are read as one text. Returns the run. */
export async function addSources(values: ListDraft, files: File[]): Promise<string> {
  const url = values.url.trim();
  if (!url && files.length === 0) throw new Error("Give a web address, files, or both.");
  if (files.length > MAX_FILES) throw new Error(`Choose at most ${MAX_FILES} files.`);
  for (const file of files) {
    if (!uploadKind(file.name)) throw new Error(`${file.name} cannot be read. Use PDF, Word (.docx), Excel (.xlsx), CSV or HTML.`);
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`${file.name} is larger than ${MAX_UPLOAD_MB} MB.`);
  }

  const dataset = (sources: { url: string; kind: unknown }[]) => parseForm(newDatasetSchema, {
    ...sources[0], fileUrls: sources.slice(1).map((source) => source.url), name: values.name, state: values.state || null, department: values.department.trim() || null,
    districts: [], prompt: values.prompt, isOfficial: values.isOfficial === "yes",
  });
  const web = url ? [{ url, kind: values.kind }] : [];
  // Find every mistake in the form before anything is stored.
  dataset(web.length > 0 ? web : [{ url: "https://not-uploaded-yet.example", kind: "pdf" }]);

  const uploaded: { url: string; kind: unknown }[] = [];
  for (const file of files) uploaded.push(await api.uploadFile(file));
  const added = await api.addDataset(dataset([...web, ...uploaded]));
  return (await api.runDataset(added.id, null)).runId;
}
