// Yerel (native) araç çağırmayı düzgün desteklemeyen modeller araç çağrısını düz metin olarak yazabiliyor:
//   <tool_call name="memory_recall">{"query":"…"}</tool_call>
//   <tool_call>{"name":"memory_recall","arguments":{…}}</tool_call>   (Qwen/Hermes)
//   <function=memory_recall>{…}</function>                            (Llama)
//   <｜tool▁calls▁begin｜><｜tool▁call▁begin｜>[function<｜tool▁sep｜>]ad…<｜tool▁call▁end｜><｜tool▁calls▁end｜>  (DeepSeek V3/V3.1)
//   <｜DSML｜ calls><｜DSML｜ invoke name="…"><｜DSML｜ parameter name="q" string="true">…</｜DSML｜ parameter>…  (DeepSeek V4/V4.1)
// Bu ara katman o metni yakalayıp gerçek araç çağrısına çevirir; böylece araç yine çalışır ve metin ekrana düşmez.
import type { LanguageModelMiddleware } from "ai";
import type { LanguageModelV4Content, LanguageModelV4StreamPart } from "@ai-sdk/provider";

export type ParsedCall = { toolName: string; input: string };

const BLOCK_RE = /<tool_call(?:\s+name\s*=\s*["']([\w.-]+)["'])?\s*>([\s\S]*?)<\/tool_call>|<function\s*=\s*([\w.-]+)\s*>([\s\S]*?)<\/function>/g;
// DeepSeek özel belirteçleri: ｜ (U+FF5C) ve ▁ (U+2581); bazı sunucular düz ASCII | ve _ ile yazar
const B = "[｜|]";
const S = "[▁_ ]";
const DS_CALL_RE = new RegExp(`<${B}tool${S}call${S}begin${B}>\\s*(?:function\\s*<${B}tool${S}sep${B}>\\s*([\\w.:-]+)|([\\w.:-]+)\\s*<${B}tool${S}sep${B}>)([\\s\\S]*?)<${B}tool${S}call${S}end${B}>`, "g");
const DS_WRAP_RE = new RegExp(`<${B}tool${S}calls${S}(?:begin|end)${B}>`, "g");
const DSML_INVOKE_RE = new RegExp(`<${B}DSML${B}\\s*invoke\\s+name="([^"]+)"\\s*>([\\s\\S]*?)<\\/${B}DSML${B}\\s*invoke\\s*>`, "g");
const DSML_PARAM_RE = new RegExp(`<${B}DSML${B}\\s*parameter\\s+name="([^"]+)"(?:\\s+string="(true|false)")?\\s*>([\\s\\S]*?)<\\/${B}DSML${B}\\s*parameter\\s*>`, "g");
const DSML_WRAP_RE = new RegExp(`<\\/?${B}DSML${B}\\s*(?:function_)?calls\\s*>`, "g");

const MARKERS = ["<tool_call", "<function=", "<｜tool▁calls", "<｜tool▁call", "<｜DSML｜", "<|tool_call", "<|DSML|"];

/** "namespace::ad" ya da "functions.ad" gibi nitelikli adları bilinen araç adına indirger. */
function resolveName(raw: string, toolNames: Set<string>): string | null {
  if (toolNames.has(raw)) return raw;
  const short = raw.split(/::|\./).pop() ?? raw;
  return toolNames.has(short) ? short : null;
}

function toInput(raw: string): string | null {
  const t = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  if (!t) return "{}";
  try {
    const v = JSON.parse(t);
    return v && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : null;
  } catch {
    return null;
  }
}

/** Metindeki araç çağrılarını ayıklar; yalnızca bilinen araç adları kabul edilir. */
export function extractTextToolCalls(text: string, toolNames: Set<string>): { calls: ParsedCall[]; rest: string } {
  const calls: ParsedCall[] = [];
  const rest = text.replace(BLOCK_RE, (all, attrName?: string, body1?: string, fnName?: string, body2?: string) => {
    let name = attrName ?? fnName;
    let input: string | null = null;
    if (name) {
      input = toInput(body1 ?? body2 ?? "");
    } else {
      try {
        const o = JSON.parse((body1 ?? "").trim()) as { name?: string; arguments?: unknown; parameters?: unknown };
        name = o.name;
        const args = typeof o.arguments === "string" ? o.arguments : JSON.stringify(o.arguments ?? o.parameters ?? {});
        input = toInput(args);
      } catch { /* geçersiz */ }
    }
    const resolved = name ? resolveName(name, toolNames) : null;
    if (!resolved || input === null) return all;
    calls.push({ toolName: resolved, input });
    return "";
  })
    // DeepSeek V3/V3.1
    .replace(DS_CALL_RE, (all, n1?: string, n2?: string, body?: string) => {
      const name = resolveName((n1 ?? n2 ?? "").trim(), toolNames);
      const input = toInput(body ?? "");
      if (!name || input === null) return all;
      calls.push({ toolName: name, input });
      return "";
    })
    // DeepSeek V4/V4.1 (DSML)
    .replace(DSML_INVOKE_RE, (all, rawName: string, body: string) => {
      const name = resolveName(rawName.trim(), toolNames);
      if (!name) return all;
      const args: Record<string, unknown> = {};
      for (const m of body.matchAll(DSML_PARAM_RE)) {
        const [, key, isString, value] = m;
        if (isString === "false") { try { args[key] = JSON.parse(value.trim()); continue; } catch { /* metin olarak al */ } }
        args[key] = value;
      }
      calls.push({ toolName: name, input: JSON.stringify(args) });
      return "";
    });
  if (!calls.length) return { calls, rest: text };
  const cleaned = rest.replace(DS_WRAP_RE, "").replace(DSML_WRAP_RE, "");
  return { calls, rest: cleaned.replace(/\n{3,}/g, "\n\n").trim() };
}

/** Metnin sonu bir işaretleyicinin başlangıcı olabilir mi? (akışta bekletilecek kısım) */
function heldSuffixStart(buf: string): number {
  for (const m of MARKERS) {
    const i = buf.indexOf(m);
    if (i >= 0) return i;
  }
  const lt = buf.lastIndexOf("<");
  if (lt >= 0 && MARKERS.some((m) => m.startsWith(buf.slice(lt)))) return lt;
  return -1;
}

let seq = 0;
const newId = () => `txtcall_${Date.now().toString(36)}_${(seq++).toString(36)}`;

export const textToolCallMiddleware: LanguageModelMiddleware = {
  specificationVersion: "v4",

  async wrapGenerate({ doGenerate, params }) {
    const result = await doGenerate();
    const names = new Set((params.tools ?? []).filter((t) => t.type === "function").map((t) => t.name));
    if (!names.size || result.content.some((c) => c.type === "tool-call")) return result;
    const content: LanguageModelV4Content[] = [];
    let found = false;
    for (const c of result.content) {
      if (c.type !== "text") { content.push(c); continue; }
      const { calls, rest } = extractTextToolCalls(c.text, names);
      if (!calls.length) { content.push(c); continue; }
      found = true;
      if (rest) content.push({ ...c, text: rest });
      for (const k of calls) content.push({ type: "tool-call", toolCallId: newId(), toolName: k.toolName, input: k.input });
    }
    return found ? { ...result, content, finishReason: { unified: "tool-calls", raw: result.finishReason.raw } } : result;
  },

  async wrapStream({ doStream, params }) {
    const res = await doStream();
    const names = new Set((params.tools ?? []).filter((t) => t.type === "function").map((t) => t.name));
    if (!names.size) return res;
    const bufs = new Map<string, string>(); // text id → bekletilen metin
    let found = false;

    const flush = (id: string, ctrl: TransformStreamDefaultController<LanguageModelV4StreamPart>) => {
      const held = bufs.get(id) ?? "";
      bufs.delete(id);
      if (!held) return;
      const { calls, rest } = extractTextToolCalls(held, names);
      if (rest) ctrl.enqueue({ type: "text-delta", id, delta: calls.length ? rest : held });
      for (const k of calls) {
        found = true;
        ctrl.enqueue({ type: "tool-call", toolCallId: newId(), toolName: k.toolName, input: k.input });
      }
    };

    const stream = res.stream.pipeThrough(new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
      transform(part, ctrl) {
        if (part.type === "text-delta") {
          const buf = (bufs.get(part.id) ?? "") + part.delta;
          const cut = heldSuffixStart(buf);
          if (cut < 0) { bufs.delete(part.id); ctrl.enqueue({ ...part, delta: buf }); return; }
          if (cut > 0) ctrl.enqueue({ ...part, delta: buf.slice(0, cut) });
          bufs.set(part.id, buf.slice(cut));
          return;
        }
        if (part.type === "text-end") { flush(part.id, ctrl); ctrl.enqueue(part); return; }
        if (part.type === "finish") {
          for (const id of [...bufs.keys()]) flush(id, ctrl);
          ctrl.enqueue(found && part.finishReason.unified !== "tool-calls" ? { ...part, finishReason: { unified: "tool-calls", raw: part.finishReason.raw } } : part);
          return;
        }
        ctrl.enqueue(part);
      },
      flush(ctrl) {
        for (const id of [...bufs.keys()]) flush(id, ctrl);
      },
    }));
    return { ...res, stream };
  },
};
