// PWA ikonlarını logo SVG'sinden üretir. Kullanım: npm run icons
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = "#0d0e10", ACCENT = "#c8102e", FG = "#e8eaed";
const mark = `<circle cx="16" cy="16" r="12.5" stroke="${ACCENT}" stroke-width="1.75"/>
<path d="M16 1.5v5M16 25.5v5M1.5 16h5M25.5 16h5" stroke="${ACCENT}" stroke-width="1.75" stroke-linecap="round"/>
<path d="M12.5 21.5V10.5h4.25a3.25 3.25 0 0 1 0 6.5H12.5M16.5 17l3.5 4.5" stroke="${FG}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
// scale: işaretin tuval içindeki oranı (maskable için güvenli alan)
const svg = (scale: number, radius = 0) => {
  const s = 32 / scale, o = (32 - s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="${radius}" fill="${BG}"/><g transform="translate(${o} ${o}) scale(${s / 32})">${mark}</g></svg>`;
};

mkdirSync("public/icons", { recursive: true });
const png = async (name: string, size: number, scale: number, radius = 0) =>
  sharp(Buffer.from(svg(scale, radius)), { density: 384 }).resize(size, size).png().toFile(`public/icons/${name}`);

await png("icon-192.png", 192, 0.82, 5);
await png("icon-512.png", 512, 0.82, 5);
await png("maskable-512.png", 512, 0.6); // tam kenarlıksız, %60 güvenli alan
await png("apple-touch-icon.png", 180, 0.82);
await png("favicon-32.png", 32, 0.9, 5);

const ico = await sharp(Buffer.from(svg(0.9, 5)), { density: 384 }).resize(32, 32).png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
head.writeUInt32LE(ico.length, 14); head.writeUInt32LE(22, 18);
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ico]));
writeFileSync("public/icons/icon.svg", svg(0.82, 5));
console.log("İkonlar üretildi");
