"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { saveRole } from "@/lib/settings/actions-ai";
import { Card, Field, selectCls, useAction } from "./ui";

export type RoleModel = { id: number; label: string; provider: string; stt: boolean; lastTestOk: boolean | null };
const ROLES = [
  { role: "chat", title: "Ana sohbet", desc: "Tüm yanıtları üreten ana model. Zorunludur." },
  { role: "vision", title: "Görsel", desc: "Ekran görüntüsü ve fotoğrafları yorumlar. Boşsa ana sohbet modeli kullanılır." },
  { role: "fast", title: "Hızlı", desc: "Özet, başlık ve hafıza çıkarımı gibi arka plan işleri. Boşsa ana model." },
  { role: "fallback", title: "Yedek", desc: "Ana model hata verirse devreye girer." },
  { role: "stt", title: "Ses→yazı", desc: "Ses ayarlarında \"Sağlayıcı\" modu seçildiğinde kullanılır." },
] as const;

export function RolesSettings({ models, roles }: { models: RoleModel[]; roles: Record<string, number | null> }) {
  const { run, busy } = useAction();
  const [vals, setVals] = useState(roles);
  return (
    <Card title="Model rolleri" desc="Her görev için hangi modelin kullanılacağını seçin.">
      {models.length === 0 && <p className="mb-3 text-[13px] text-warning">Önce &quot;LLM Sağlayıcıları&quot; sekmesinden bir sağlayıcı ve model ekleyin.</p>}
      <div className="divide-y divide-border">
        {ROLES.map(({ role, title, desc }) => {
          const cur = models.find((m) => m.id === vals[role]);
          return (
            <div key={role} className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_1.2fr] sm:gap-6">
              <div>
                <p className="text-[14px] font-medium text-fg">{title}</p>
                <p className="text-[12px] leading-snug text-subtle">{desc}</p>
              </div>
              <Field label="Model">
                <select
                  className={selectCls} disabled={busy} value={vals[role] ?? ""}
                  onChange={async (e) => {
                    const v = e.target.value ? Number(e.target.value) : null;
                    const prev = vals[role];
                    setVals({ ...vals, [role]: v });
                    const r = await run(() => saveRole(role, v), `${title} rolü kaydedildi`);
                    if (!r?.ok) setVals((x) => ({ ...x, [role]: prev }));
                  }}
                >
                  <option value="">{role === "chat" ? "Seçiniz…" : "— Atanmamış —"}</option>
                  {models.filter((m) => role === "stt" || !m.stt).map((m) => <option key={m.id} value={m.id}>{m.label} · {m.provider}</option>)}
                </select>
                {cur && (
                  <span className="block pt-0.5">
                    {cur.lastTestOk === null ? <Badge>Test edilmedi</Badge> : <Badge tone={cur.lastTestOk ? "success" : "danger"}>{cur.lastTestOk ? "Son test başarılı" : "Son test başarısız"}</Badge>}
                  </span>
                )}
              </Field>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
