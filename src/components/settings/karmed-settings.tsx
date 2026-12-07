"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { saveKarmed } from "@/lib/settings/actions";
import { Card, Field, inputCls, selectCls, useAction } from "./ui";

const PRIV: Record<string, string> = {
  dba: "Tüm sistem görünümlerine (DBA_*, V$*) erişebilir; tanılama sorguları tam çalışır.",
  catalog: "SELECT_CATALOG_ROLE ile sözlük/performans görünümlerini okuyabilir.",
  hbys: "Yalnızca HBYS şemasındaki nesnelere erişim vardır; ALL_*/USER_* görünümleriyle sınırlı kalınır.",
  unknown: "Yetki bilinmiyor; asistan yalnızca ALL_*/USER_* görünümlerini varsayar.",
};

export function KarmedSettings({ oracleVersion, schemaOwner, dbPrivilege }: { oracleVersion: string; schemaOwner: string; dbPrivilege: string }) {
  const { run, busy } = useAction();
  const [ver, setVer] = useState(oracleVersion);
  const [owner, setOwner] = useState(schemaOwner);
  const [priv, setPriv] = useState(dbPrivilege);
  return (
    <Card title="Karmed veritabanı" desc="Asistanın ürettiği SQL'lerin uyumlu olması için Oracle ortamı bilgileri.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Oracle sürümü" hint='EDMX "ProviderManifestToken 11.2" → 11g seçin. 11g seçilince FETCH FIRST / IDENTITY gibi 12c+ söz dizimleri kullanılmaz.'>
          <select className={selectCls} value={ver} onChange={(e) => setVer(e.target.value)}><option value="11g">11g</option><option value="12c+">12c ve üzeri</option></select>
        </Field>
        <Field label="Şema sahibi" hint="Tablo adları bu sahiple öneklenir (örn. HBYS.HASTA)."><input className={inputCls} value={owner} onChange={(e) => setOwner(e.target.value)} autoCapitalize="characters" /></Field>
        <Field label="DB yetkisi" className="sm:col-span-2" hint={PRIV[priv]}>
          <select className={selectCls} value={priv} onChange={(e) => setPriv(e.target.value)}>
            <option value="dba">DBA</option><option value="catalog">SELECT_CATALOG_ROLE</option><option value="hbys">Yalnız HBYS</option><option value="unknown">Bilinmiyor</option>
          </select>
        </Field>
      </div>
      <div className="mt-4 flex justify-end"><Button variant="primary" disabled={busy || !owner.trim()} onClick={() => run(() => saveKarmed({ oracleVersion: ver, schemaOwner: owner, dbPrivilege: priv }), "Karmed ayarları kaydedildi")}>Kaydet</Button></div>
    </Card>
  );
}
