import { uploadedPath } from "@testabc/shared";
import type { ReactNode } from "react";

const isGoogleSearch = (url: string) => /^https:\/\/www\.google\.com\/search\?/i.test(url);

/** Source links come from outside, so only http and https become links. */
export function SourceLink({ url, children }: { url: string; children?: ReactNode }) {
  if (!/^https?:\/\//i.test(url)) return <span>{url}</span>;
  // An uploaded file opens in this app, even if the app has moved to another address since.
  const path = uploadedPath(url);
  const text = path ? `Uploaded file: ${path.split("/")[1]}` : isGoogleSearch(url) ? "Google search, looked at by a person" : url;
  return <a href={path ? `/dataset-files/${path}` : url} target="_blank" rel="noopener noreferrer">{children ?? text}</a>;
}
