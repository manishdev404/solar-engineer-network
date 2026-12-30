"use client";
import { DEFAULT_PAGE_SIZE, type PageChoice } from "@testabc/shared";
import { useKept } from "../useKept/useKept";

export interface PagesState extends PageChoice { setPage: (page: number) => void; setSize: (size: number) => void }

/** Remembers the page and the size of one list. Another filter (`of`) is another list, so it starts at page 1. */
export function usePages(name: string, of = ""): PagesState {
  const [size, keepSize] = useKept<number>(`pages.size:${name}`, DEFAULT_PAGE_SIZE);
  const [kept, keepPage] = useKept(`pages.page:${name}`, { of, page: 1 });
  const setPage = (page: number) => keepPage({ of, page });
  return { size, page: kept.of === of ? kept.page : 1, setPage, setSize: (next) => { keepSize(next); setPage(1); } };
}
