import type { Metadata } from "next";
import { count, desc, eq } from "drizzle-orm";
import { BookOpen, Database, FileText, GitBranch, Layers } from "lucide-react";
import { db, schema } from "@/lib/db/client";
import { Badge } from "@/components/ui/badge";
import { KbUploadButton } from "@/components/shell/kb-upload-button";

export const metadata: Metadata = { title: "Bilgi Tabanı" };

export default async function KnowledgeBasePage() {
  const [[docs], [chunks], [tables], [rels], list] = await Promise.all([
    db.select({ n: count() }).from(schema.kbDocuments),
    db.select({ n: count() }).from(schema.kbChunks),
    db.select({ n: count() }).from(schema.schemaTables),
    db.select({ n: count() }).from(schema.schemaRelations),
    db
      .select({
        id: schema.kbDocuments.id,
        title: schema.kbDocuments.title,
        module: schema.kbDocuments.module,
        origin: schema.kbDocuments.origin,
        createdAt: schema.kbDocuments.createdAt,
        chunks: count(schema.kbChunks.id),
      })
      .from(schema.kbDocuments)
      .leftJoin(schema.kbChunks, eq(schema.kbChunks.documentId, schema.kbDocuments.id))
      .groupBy(schema.kbDocuments.id)
      .orderBy(desc(schema.kbDocuments.createdAt))
      .limit(200),
  ]);

  const nf = new Intl.NumberFormat("tr-TR");
  const stats = [
    { label: "Doküman", value: docs.n, icon: FileText },
    { label: "Bilgi parçası", value: chunks.n, icon: Layers },
    { label: "Şema tablosu", value: tables.n, icon: Database },
    { label: "Tablo ilişkisi", value: rels.n, icon: GitBranch },
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-fg">Bilgi Tabanı</h1>
            <p className="mt-1 text-[13px] text-muted">Karmed kılavuzları, prosedürler ve şema kataloğu. Asistan yanıtlarını bunlara dayandırır.</p>
          </div>
          <KbUploadButton />
        </header>

        <div className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-4">
          {stats.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-lg border border-border bg-surface px-4 py-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Icon className="size-3.5" /> {label}
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-fg">{nf.format(value)}</p>
            </div>
          ))}
        </div>

        <section className="mt-8">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-subtle">Dokümanlar</h2>
          {list.length === 0 ? (
            <div className="mt-3 flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
              <BookOpen className="size-6 text-subtle" />
              <p className="mt-3 text-[14px] font-medium text-fg">Henüz doküman yok</p>
              <p className="mt-1 max-w-sm text-[13px] text-muted">PDF, DOCX, XLSX, CSV veya TXT yükleyerek bilgi tabanını genişletebilirsin.</p>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
              {list.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <FileText className="size-4 shrink-0 text-subtle" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] text-fg">{d.title}</p>
                    <p className="text-[11px] text-subtle">
                      {nf.format(d.chunks)} parça · {d.createdAt.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  {d.module && <Badge tone="accent">{d.module}</Badge>}
                  <Badge>{d.origin === "upload" ? "Yüklendi" : "Hazır"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
