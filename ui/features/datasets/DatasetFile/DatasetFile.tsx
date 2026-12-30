"use client";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/Loading/Loading";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";

/** The lasting address of an uploaded file. It asks for a short-lived link and opens that. The link is never kept, because it expires. */
export function DatasetFile() {
  const { id, name } = useParams<{ id: string; name: string }>();
  const { error, run } = useAction();
  useEffect(() => {
    void run(async () => window.location.replace((await api.datasetFile(`${id}/${name}`)).url));
  }, [id, name, run]);
  return <Loading error={error} />;
}
