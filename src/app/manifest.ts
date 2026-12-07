import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "REDGUN",
    short_name: "REDGUN",
    description: "Hendek Devlet Hastanesi Bilgi İşlem için Karmed HBYS asistanı",
    lang: "tr",
    dir: "ltr",
    display: "standalone",
    start_url: "/",
    scope: "/",
    background_color: "#0d0e10",
    theme_color: "#0d0e10",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Yeni sohbet", url: "/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Arıza kayıtları", url: "/arizalar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
