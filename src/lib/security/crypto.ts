import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// API anahtarları DB'de AES-256-GCM ile şifreli tutulur. Biçim: v1:iv:tag:data (base64)
function key(): Buffer {
  const k = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("ENCRYPTION_KEY 32 bayt base64 olmalı");
  return k;
}
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}
export function decrypt(enc: string): string {
  const [v, iv, tag, data] = enc.split(":");
  if (v !== "v1") throw new Error("Bilinmeyen şifre biçimi");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
/** Arayüzde gösterim: "sk-a…9xQ2" */
export function maskKey(plain: string): string {
  if (plain.length <= 8) return "••••";
  return `${plain.slice(0, 4)}…${plain.slice(-4)}`;
}
