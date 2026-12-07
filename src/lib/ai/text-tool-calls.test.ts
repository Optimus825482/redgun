import { describe, expect, it } from "vitest";
import { generateText, isStepCount, simulateReadableStream, streamText, tool, wrapLanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { extractTextToolCalls, textToolCallMiddleware } from "./text-tool-calls";

const names = new Set(["memory_recall", "kb_search"]);

describe("extractTextToolCalls", () => {
  it("name özniteliği biçimi", () => {
    const r = extractTextToolCalls('<tool_call name="memory_recall">{"query": "Erkan Erdem"}</tool_call>', names);
    expect(r.calls).toEqual([{ toolName: "memory_recall", input: '{"query":"Erkan Erdem"}' }]);
    expect(r.rest).toBe("");
  });
  it("Qwen/Hermes biçimi ve çevre metin", () => {
    const r = extractTextToolCalls('Bakıyorum.\n<tool_call>\n{"name": "kb_search", "arguments": {"query": "eczane"}}\n</tool_call>', names);
    expect(r.calls).toEqual([{ toolName: "kb_search", input: '{"query":"eczane"}' }]);
    expect(r.rest).toBe("Bakıyorum.");
  });
  it("Llama function biçimi", () => {
    expect(extractTextToolCalls('<function=kb_search>{"query":"x"}</function>', names).calls[0].toolName).toBe("kb_search");
  });
  it("DeepSeek V3.1 özel belirteçleri", () => {
    const t = 'Bakalım <｜tool▁calls▁begin｜><｜tool▁call▁begin｜>memory_recall<｜tool▁sep｜>{"query": "Erkan Erdem"}<｜tool▁call▁end｜><｜tool▁calls▁end｜>';
    expect(extractTextToolCalls(t, names)).toEqual({ calls: [{ toolName: "memory_recall", input: '{"query":"Erkan Erdem"}' }], rest: "Bakalım" });
  });
  it("DeepSeek V3 function + json çiti", () => {
    const t = '<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>function<｜tool▁sep｜>kb_search\n```json\n{"query":"eczane"}\n```<｜tool▁call▁end｜><｜tool▁calls▁end｜>';
    expect(extractTextToolCalls(t, names).calls).toEqual([{ toolName: "kb_search", input: '{"query":"eczane"}' }]);
  });
  it("DeepSeek V4.1 DSML (boşluklu etiketler, tipli parametre, nitelikli ad)", () => {
    const t = `<｜DSML｜ calls>
<｜DSML｜ invoke name="functions::memory_recall">
<｜DSML｜ parameter name="query" string="true">Erkan Erdem</｜DSML｜ parameter>
<｜DSML｜ parameter name="limit" string="false">5</｜DSML｜ parameter>
</｜DSML｜ invoke>
</｜DSML｜ calls>`;
    expect(extractTextToolCalls(t, names)).toEqual({ calls: [{ toolName: "memory_recall", input: '{"query":"Erkan Erdem","limit":5}' }], rest: "" });
  });
  it("bilinmeyen araç ya da bozuk JSON metinde kalır", () => {
    const t = '<tool_call name="rm_rf">{}</tool_call> <tool_call name="kb_search">{bozuk</tool_call>';
    expect(extractTextToolCalls(t, names)).toEqual({ calls: [], rest: t });
  });
});

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
const recall = tool({ description: "hafıza", inputSchema: z.object({ query: z.string() }), execute: async ({ query }) => `Bulundu: ${query}` });

function streamingMock(firstTurn: string[]) {
  let call = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const chunks = call++ === 0 ? firstTurn : ["Erkan Erdem, ", "uygulamayı geliştiren kişi."];
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t" },
            ...chunks.map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
            { type: "text-end", id: "t" },
            { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
          ],
        }),
      };
    },
  });
}

describe("textToolCallMiddleware", () => {
  it("akışta parçalı gelen metin çağrısını araca çevirir ve döngü devam eder", async () => {
    const model = wrapLanguageModel({
      model: streamingMock(["Bir bakayım. <tool", '_call name="memory_recall">{"query": ', '"Erkan Erdem"}</tool_call>']),
      middleware: textToolCallMiddleware,
    });
    const r = streamText({ model, prompt: "Erkan Erdem kim", tools: { memory_recall: recall }, stopWhen: isStepCount(3) });
    const text = await r.text;
    const steps = await r.steps;
    expect(steps[0].toolCalls.map((c) => c.toolName)).toEqual(["memory_recall"]);
    expect(steps[0].toolResults[0].output).toBe("Bulundu: Erkan Erdem");
    expect(steps[0].text).toBe("Bir bakayım. ");
    expect(text).toBe("Erkan Erdem, uygulamayı geliştiren kişi.");
  });

  it("DSML akışta parçalı gelse de yakalanır", async () => {
    const model = wrapLanguageModel({
      model: streamingMock(["<｜DS", 'ML｜ calls>\n<｜DSML｜ invoke name="memory_recall">', '<｜DSML｜ parameter name="query" string="true">Erkan Erdem</｜DSML｜ parameter>', "</｜DSML｜ invoke>\n</｜DSML｜ calls>"]),
      middleware: textToolCallMiddleware,
    });
    const r = streamText({ model, prompt: "x", tools: { memory_recall: recall }, stopWhen: isStepCount(3) });
    expect(await r.text).toBe("Erkan Erdem, uygulamayı geliştiren kişi.");
    expect((await r.steps)[0].toolResults[0].output).toBe("Bulundu: Erkan Erdem");
  });

  it("normal metinde < işaretini bozmaz", async () => {
    const model = wrapLanguageModel({ model: streamingMock(["a < b ve <b>", "kalın</b> metin"]), middleware: textToolCallMiddleware });
    const r = streamText({ model, prompt: "x", tools: { memory_recall: recall } });
    expect(await r.text).toBe("a < b ve <b>kalın</b> metin");
  });

  it("generateText yolunda da çalışır", async () => {
    let call = 0;
    const base = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text", text: call++ === 0 ? '<tool_call name="memory_recall">{"query":"x"}</tool_call>' : "Tamam." }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      }),
    });
    const r = await generateText({ model: wrapLanguageModel({ model: base, middleware: textToolCallMiddleware }), prompt: "x", tools: { memory_recall: recall }, stopWhen: isStepCount(3) });
    expect(r.steps[0].toolCalls).toHaveLength(1);
    expect(r.text).toBe("Tamam.");
  });
});
