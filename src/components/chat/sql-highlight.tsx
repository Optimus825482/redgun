import type { ReactNode } from "react";

const KEYWORDS = new Set(
  ("select from where and or not in is null as on join inner left right full outer cross group by order having union all distinct " +
    "with case when then else end between like exists insert update delete into values set create alter drop table view index " +
    "rownum asc desc nulls first last fetch next rows only offset over partition connect prior start level minus intersect " +
    "commit rollback grant revoke begin declare cursor sysdate systimestamp dual any some escape for nowait skip locked").split(" "),
);
const FUNCS = new Set(
  ("count sum avg min max nvl nvl2 coalesce decode to_char to_date to_number trunc round substr instr upper lower trim ltrim rtrim " +
    "length replace lpad rpad listagg row_number rank dense_rank lag lead greatest least cast extract add_months months_between sys_context").split(" "),
);

const TOKEN = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_$#]*)|(\s+|[^\sA-Za-z0-9_'-]+|-)/g;

/** Basit Oracle SQL renklendirme: anahtar kelime, fonksiyon, dize, sayı, yorum. */
export function highlightSql(sql: string): ReactNode[] {
  const out: ReactNode[] = [];
  let m: RegExpExecArray | null;
  let i = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(sql))) {
    const [t, com, str, num, word] = m;
    const k = i++;
    if (com) out.push(<span key={k} className="sql-com">{t}</span>);
    else if (str) out.push(<span key={k} className="sql-str">{t}</span>);
    else if (num) out.push(<span key={k} className="sql-num">{t}</span>);
    else if (word && KEYWORDS.has(word.toLowerCase())) out.push(<span key={k} className="sql-kw">{t}</span>);
    else if (word && FUNCS.has(word.toLowerCase())) out.push(<span key={k} className="sql-fn">{t}</span>);
    else out.push(t);
  }
  return out;
}

const CODE_KW = new Set(
  ("if else elif for foreach while do switch case break continue return function def class new var let const import from export " +
    "try catch except finally throw raise public private protected static void int string bool true false null none undefined " +
    "this self using namespace async await in is not and or echo param begin end then fi esac lambda yield").split(" "),
);
const CODE_TOKEN =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*(?:REM|::)[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\$?[A-Za-z_][A-Za-z0-9_-]*)|(\s+|[^\sA-Za-z0-9_$]+|\$)/gim;

/** Genel kod renklendirme (PowerShell, bash, C#, JS, Python, JSON, XML...): yorum, dize, sayı, anahtar kelime. */
export function highlightCode(code: string, lang: string): ReactNode[] {
  if (/^(sql|plsql|oracle)$/i.test(lang)) return highlightSql(code);
  if (/^(text|txt|log|plain|)$/i.test(lang)) return [code];
  const hashComments = /^(bash|sh|shell|zsh|powershell|ps1|ps|python|py|yaml|yml|ini|conf|dockerfile)$/i.test(lang);
  const out: ReactNode[] = [];
  let m: RegExpExecArray | null;
  let i = 0;
  CODE_TOKEN.lastIndex = 0;
  while ((m = CODE_TOKEN.exec(code))) {
    const [t, com, str, num, word] = m;
    const k = i++;
    if (com && (hashComments || !t.trimStart().startsWith("#"))) out.push(<span key={k} className="sql-com">{t}</span>);
    else if (str) out.push(<span key={k} className="sql-str">{t}</span>);
    else if (num) out.push(<span key={k} className="sql-num">{t}</span>);
    else if (word?.startsWith("$")) out.push(<span key={k} className="sql-fn">{t}</span>);
    else if (word && CODE_KW.has(word.toLowerCase())) out.push(<span key={k} className="sql-kw">{t}</span>);
    else out.push(t);
  }
  return out;
}
