// Sunucu açılışında bir kez çalışır. Embedding kuyruğu için tekil arka plan döngüsü (5 sn).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as unknown as { __redgunEmbedLoop?: NodeJS.Timeout };
  if (g.__redgunEmbedLoop) return;
  const { processEmbeddingJobs } = await import("./lib/embed/worker");
  let busy = false;
  g.__redgunEmbedLoop = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      // Aktif model yoksa ve modele bağlı iş yoksa sessizce 0 döner.
      while ((await processEmbeddingJobs(64)) >= 64) { /* kuyruk boşalana kadar devam */ }
    } catch (e) {
      console.error("[embed-loop]", e instanceof Error ? e.message : e);
    } finally {
      busy = false;
    }
  }, 5000);
  g.__redgunEmbedLoop.unref?.();
}
