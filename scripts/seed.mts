// İlk kurulum: ayar satırı (şifre hash), varsayılan SOUL, C4 hata kodları. Tekrar çalıştırmak güvenli.
import postgres from "postgres";
import { hash } from "@node-rs/argon2";
import { readFileSync } from "node:fs";
import { C4_CODES } from "../src/lib/karmed/c4-codes-data.ts";

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const [s] = await sql`select id from app_settings where id = 1`;
if (!s) {
  const pw = process.env.INITIAL_PASSWORD || "123456Aa";
  await sql`insert into app_settings (id, password_hash, password_is_default) values (1, ${await hash(pw)}, true)`;
  console.log("Ayarlar oluşturuldu (ilk şifre ayarlandı)");
}
const defaultSoul = readFileSync("soul/default-soul.md", "utf8");
const souls = await sql`select id, content, note from soul_versions order by id`;
if (!souls.length) {
  await sql`insert into soul_versions (content, active, note) values (${defaultSoul}, true, 'Varsayılan')`;
  console.log("Varsayılan SOUL yüklendi");
} else if (souls.every((v) => String(v.note ?? "").startsWith("Varsayılan")) && souls[souls.length - 1].content !== defaultSoul) {
  // Tamer SOUL'u hiç düzenlemediyse varsayılanın yeni sürümünü etkinleştir (eski sürümler geçmişte kalır)
  await sql.begin(async (tx) => {
    await tx`update soul_versions set active = false where active`;
    await tx`insert into soul_versions (content, active, note) values (${defaultSoul}, true, 'Varsayılan (güncellendi)')`;
  });
  console.log("Varsayılan SOUL güncellendi");
}
for (const c of C4_CODES) {
  await sql`insert into c4_error_codes (code, meaning, action) values (${c.code}, ${c.meaning}, ${c.action})
            on conflict (code) do update set meaning = excluded.meaning, action = excluded.action`;
}
console.log(`C4 kodları: ${C4_CODES.length}`);
await sql.end();
