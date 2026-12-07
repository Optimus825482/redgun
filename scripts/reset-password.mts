// Şifre unutulursa: npm run reset-password → şifre INITIAL_PASSWORD (varsayılan 123456Aa) olur, tüm oturumlar düşer.
import postgres from "postgres";
import { hash } from "@node-rs/argon2";
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const pw = process.env.INITIAL_PASSWORD || "123456Aa";
await sql`update app_settings set password_hash = ${await hash(pw)}, password_is_default = true, session_version = session_version + 1 where id = 1`;
await sql`delete from login_attempts`;
console.log("Şifre sıfırlandı");
await sql.end();
