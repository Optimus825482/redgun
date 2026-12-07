import "server-only";
import { pg } from "@/lib/db/client";
import { ingestWithSql, type IngestInput } from "./ingest-core";

/** Belgeyi parçalara ayırıp KB'ye ekler; aynı içerik (sha256) tekrar yüklenirse mevcut belge döner. */
export async function ingestDocument(input: {
  title: string; module?: string | null; text: string; sourcePath?: string; origin: "seed" | "upload";
}): Promise<{ documentId: number; chunks: number }> {
  return ingestWithSql(pg, input satisfies IngestInput);
}
