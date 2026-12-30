export interface Prompt {
  name: string;
  system: string;
  user: string;
}

/** Scraped text goes to a model only through here. It cannot close the block early. */
export const pageData = (text: string) =>
  `<page_data>\n${text.replace(/<\s*\/?\s*page_data[^>]*>/gi, "[removed]")}\n</page_data>`;
