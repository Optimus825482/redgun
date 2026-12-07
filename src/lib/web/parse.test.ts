import { describe, expect, it } from "vitest";
import { htmlToText, isPrivateAddress, parseDuckDuckGoHtml, parseDuckDuckGoLite } from "./parse";

const DDG_HTML = `
<div class="result results_links results_links_deep result--ad"><div class="links_main"><a rel="nofollow" class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x">Reklam</a></div></div>
<div class="result results_links results_links_deep web-result "><div class="links_main links_deep result__body">
<h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fdocs.oracle.com%2Ferror%2FORA%2D12541&amp;rut=abc">ORA-12541: <b>TNS</b>:no listener</a></h2>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=x">Cause: The connection request could not be completed because the listener is not running &amp; ...</a>
</div></div>
<div class="result results_links results_links_deep web-result "><div class="links_main links_deep result__body">
<h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fstackoverflow.com%2Fq%2F1">Fix listener</a></h2>
<a class="result__snippet" href="#">Start it with lsnrctl start</a>
</div></div>`;

const DDG_LITE = `<table><tr><td>1.&nbsp;</td><td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa" class='result-link'>Example A</a></td></tr>
<tr><td>&nbsp;</td><td class='result-snippet'>Snippet <b>A</b> text</td></tr></table>`;

describe("DuckDuckGo ayrıştırma", () => {
  it("HTML sürümünden reklamı atlayıp gerçek adresleri çıkarır", () => {
    const r = parseDuckDuckGoHtml(DDG_HTML, 5);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({
      title: "ORA-12541: TNS:no listener",
      url: "https://docs.oracle.com/error/ORA-12541",
      snippet: "Cause: The connection request could not be completed because the listener is not running & ...",
    });
    expect(r[1].url).toBe("https://stackoverflow.com/q/1");
  });
  it("sonuç sayısını sınırlar", () => {
    expect(parseDuckDuckGoHtml(DDG_HTML, 1)).toHaveLength(1);
  });
  it("lite sürümünü ayrıştırır", () => {
    expect(parseDuckDuckGoLite(DDG_LITE)).toEqual([{ title: "Example A", url: "https://example.com/a", snippet: "Snippet A text" }]);
  });
});

describe("htmlToText", () => {
  it("script/nav atar, başlık ve listeleri korur", () => {
    const html = `<html><head><title>Kılavuz &amp; Notlar</title><style>p{}</style></head><body>
      <nav>Menü linkleri</nav><script>alert(1)</script>
      <h1>Listener</h1><p>Önce <b>durumu</b> kontrol et.</p><ul><li>lsnrctl status</li><li>lsnrctl start</li></ul>
      <pre><code>lsnrctl status &gt; out.txt</code></pre><footer>telif</footer></body></html>`;
    const { title, text } = htmlToText(html);
    expect(title).toBe("Kılavuz & Notlar");
    expect(text).toContain("## Listener");
    expect(text).toContain("Önce durumu kontrol et.");
    expect(text).toContain("- lsnrctl status");
    expect(text).toContain("lsnrctl status > out.txt");
    expect(text).not.toMatch(/Menü|alert|telif/);
  });
});

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])("%s özel", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(["8.8.8.8", "172.32.0.1", "142.250.0.1", "2606:4700::1111"])("%s genel", (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});
