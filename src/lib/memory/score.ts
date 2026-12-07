// Saf yardımcılar (DB'siz) — test edilebilir.
import type { UIMessage } from "ai";

/** Zaman sönümü: eski kayıt kaybolmaz, yalnızca eşit benzerlikte yenisi öne geçer. */
export function decayScore(score: number, date: Date | string, now: Date = new Date()): number {
  const days = Math.max(0, (now.getTime() - new Date(date).getTime()) / 86_400_000);
  return score * (0.7 + 0.3 * Math.exp(-days / 180));
}

/** FTS için OR'lu tsquery metni (to_tsquery). Boşsa null. */
export function toOrTsQuery(q: string): string | null {
  const words = (q.toLocaleLowerCase("tr").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2).slice(0, 16);
  return words.length ? [...new Set(words)].join(" | ") : null;
}

/** UIMessage → aranabilir düz metin (metin + araç adları + dosya adları). */
export function uiMessageText(m: Pick<UIMessage, "parts">): string {
  const out: string[] = [];
  for (const p of m.parts as Array<Record<string, unknown> & { type: string }>) {
    if (p.type === "text" && typeof p.text === "string") out.push(p.text);
    else if (p.type === "file") out.push(`[ek: ${(p.filename as string) ?? p.mediaType}]`);
    else if (p.type.startsWith("tool-") || p.type === "dynamic-tool") {
      const name = p.type === "dynamic-tool" ? String(p.toolName) : p.type.slice(5);
      const o = p.output === undefined ? "" : JSON.stringify(p.output).slice(0, 400);
      out.push(`[araç ${name}${o ? `: ${o}` : ""}]`);
    }
  }
  return out.join("\n").trim();
}

/** Yanıt metnindeki kaynak etiketlerini ayıklar: [KB: x] [Şema: T] [Arıza #n] [Hafıza] [Web: alan] [C4]. */
export function extractSourceTags(text: string): Array<{ type: string; ref: string; title: string }> {
  const out = new Map<string, { type: string; ref: string; title: string }>();
  const re = /\[(KB|Şema|Arıza|Hafıza|Web|C4)(?:\s*[:#]\s*#?([^\]]{1,120}))?\]/g;
  const map: Record<string, string> = { KB: "kb", "Şema": "schema", "Arıza": "incident", "Hafıza": "memory", Web: "web", C4: "c4" };
  for (const m of text.matchAll(re)) {
    const type = map[m[1]];
    const val = (m[2] ?? "").trim();
    const ref = type === "incident" ? `incident:${val.replace(/^#/, "").split(/[,\s]/)[0]}` : val ? `${type}:${val}` : type;
    if (!out.has(ref)) out.set(ref, { type, ref, title: m[0].slice(1, -1) });
  }
  return [...out.values()];
}

/** Bütçeye sığacak kadar satırı sırayla alır. */
export function fillBudget(lines: string[], budgetChars: number): string[] {
  const out: string[] = [];
  let used = 0;
  for (const l of lines) {
    if (used + l.length + 1 > budgetChars) continue;
    out.push(l);
    used += l.length + 1;
  }
  return out;
}
