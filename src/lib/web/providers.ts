// Web arama sağlayıcı tanımları (istemci + sunucu ortak).
export const SEARCH_KINDS = ["duckduckgo", "searxng", "tavily", "brave", "exa", "serper", "jina"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export type SearchProviderMeta = {
  kind: SearchKind;
  label: string;
  needsKey: boolean;
  needsUrl: boolean;
  free: string; // ücretsiz kullanım özeti
  signup?: string;
  keyPlaceholder?: string;
};

export const SEARCH_PROVIDERS: Record<SearchKind, SearchProviderMeta> = {
  duckduckgo: { kind: "duckduckgo", label: "DuckDuckGo", needsKey: false, needsUrl: false, free: "Anahtarsız, ücretsiz. Yoğun kullanımda geçici olarak sınırlanabilir." },
  searxng: { kind: "searxng", label: "SearXNG (kendi sunucun)", needsKey: false, needsUrl: true, free: "Açık kaynak, sınırsız. JSON çıktısı açık bir SearXNG adresi gerekir.", signup: "https://docs.searxng.org/" },
  tavily: { kind: "tavily", label: "Tavily", needsKey: true, needsUrl: false, free: "Ayda 1.000 ücretsiz kredi, kart gerekmez.", signup: "https://app.tavily.com/", keyPlaceholder: "tvly-…" },
  brave: { kind: "brave", label: "Brave Search", needsKey: true, needsUrl: false, free: "Aylık ücretsiz kredi (~1.000 arama).", signup: "https://api-dashboard.search.brave.com/", keyPlaceholder: "BSA…" },
  exa: { kind: "exa", label: "Exa", needsKey: true, needsUrl: false, free: "Aylık ücretsiz kredi, kart gerekmez.", signup: "https://dashboard.exa.ai/", keyPlaceholder: "exa anahtarı" },
  serper: { kind: "serper", label: "Serper (Google)", needsKey: true, needsUrl: false, free: "Kayıtta 2.500 ücretsiz sorgu.", signup: "https://serper.dev/", keyPlaceholder: "serper anahtarı" },
  jina: { kind: "jina", label: "Jina Search", needsKey: true, needsUrl: false, free: "Yeni anahtara 10M ücretsiz token (~1.000 arama).", signup: "https://jina.ai/api-dashboard/", keyPlaceholder: "jina_…" },
};

export type SearchProviderItem = {
  id: number;
  kind: SearchKind;
  baseUrl: string | null;
  active: boolean;
  priority: number;
  keyMasked: string | null;
};
