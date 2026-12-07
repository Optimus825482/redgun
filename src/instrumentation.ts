// Sunucu açılışında bir kez çalışır: embedding kuyruğu (5 sn) ve hatırlatıcı dağıtıcısı (30 sn).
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

  // Hatırlatıcı dağıtıcısı (30 sn): uygulama kimsede açık olmasa da alarmları ateşler ve web push gönderir.
  const { dispatchDueReminders } = await import("./lib/routines/service");
  let rBusy = false;
  const t = setInterval(async () => {
    if (rBusy) return;
    rBusy = true;
    try { await dispatchDueReminders(); }
    catch (e) { console.error("[reminder-loop]", e instanceof Error ? e.message : e); }
    finally { rBusy = false; }
  }, 30_000);
  t.unref?.();
}
