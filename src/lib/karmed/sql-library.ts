// Oracle 11g teşhis SQL kütüphanesi (saf). Hepsi salt okunur ve satır sınırlı (ROWNUM).
// requires: 'dba' → DBA rolü; 'catalog' → SELECT_CATALOG_ROLE (v$ / dba_ görünümleri); 'any' → all_/user_ görünümleri.

export type SqlCategory = "locks" | "slow" | "tablespace" | "stats" | "size" | "waits" | "sessions";
export type DbPrivilege = "dba" | "catalog" | "hbys" | "unknown";
export type SqlTemplate = { title: string; sql: string; explanation: string; expect: string; requires: "dba" | "catalog" | "any" };

const T: Record<SqlCategory, SqlTemplate[]> = {
  locks: [
    {
      title: "Kilitleyen ve bekleyen oturumlar",
      requires: "catalog",
      sql: `SELECT w.sid AS bekleyen_sid, w.username AS bekleyen_kullanici, w.machine AS bekleyen_makine,
       w.seconds_in_wait AS bekleme_sn, w.event,
       b.sid AS kilitleyen_sid, b.serial# AS kilitleyen_serial, b.username AS kilitleyen_kullanici,
       b.machine AS kilitleyen_makine, b.program AS kilitleyen_program, b.status AS kilitleyen_durum
FROM v$session w
JOIN v$session b ON b.sid = w.blocking_session
WHERE w.blocking_session IS NOT NULL AND ROWNUM <= 100`,
      explanation: "Başka bir oturumu bekleten (blocking) oturumları ve bekleyenleri listeler.",
      expect: "Boş sonuç = şu an kilit beklemesi yok. Satır varsa KILITLEYEN_MAKINE/PROGRAM ile hangi istemcinin kilidi tuttuğunu bulun; INACTIVE durumdaki kilitleyen genelde commit edilmemiş işlemdir.",
    },
    {
      title: "Kilitli nesneler (hangi tablo kilitli)",
      requires: "catalog",
      sql: `SELECT o.owner, o.object_name, lo.session_id AS sid, s.serial#, s.username, s.machine, s.program,
       DECODE(lo.locked_mode, 2, 'Row-S', 3, 'Row-X', 4, 'Share', 5, 'S/Row-X', 6, 'Exclusive', TO_CHAR(lo.locked_mode)) AS kilit_modu,
       ROUND(s.last_call_et / 60) AS dk
FROM v$locked_object lo
JOIN dba_objects o ON o.object_id = lo.object_id
JOIN v$session s ON s.sid = lo.session_id
WHERE o.owner = 'HBYS' AND ROWNUM <= 100`,
      explanation: "HBYS şemasında kilit tutulan tabloları ve kilidi tutan oturumu gösterir.",
      expect: "Uzun süredir (DK yüksek) kilit tutan INACTIVE oturum, ekranda takılma/donma sebebi olabilir.",
    },
  ],
  slow: [
    {
      title: "En çok süre harcayan SQL'ler",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT sql_id, parsing_schema_name AS sema, executions AS calisma,
         ROUND(elapsed_time / 1e6) AS toplam_sn,
         ROUND(elapsed_time / NULLIF(executions, 0) / 1e6, 2) AS ort_sn,
         buffer_gets, disk_reads, SUBSTR(sql_text, 1, 200) AS sql_metni
  FROM v$sql
  WHERE parsing_schema_name = 'HBYS'
  ORDER BY elapsed_time DESC
) WHERE ROWNUM <= 20`,
      explanation: "Paylaşımlı havuzdaki HBYS sorgularını toplam süreye göre sıralar.",
      expect: "ORT_SN yüksek ve CALISMA çok olanlar öncelikli. SQL_ID ile plan incelenebilir.",
    },
    {
      title: "Şu an uzun süren aktif sorgular",
      requires: "catalog",
      sql: `SELECT s.sid, s.serial#, s.username, s.machine, s.program, s.sql_id,
       ROUND(s.last_call_et / 60, 1) AS dk, s.event, SUBSTR(q.sql_text, 1, 200) AS sql_metni
FROM v$session s
LEFT JOIN v$sql q ON q.sql_id = s.sql_id AND q.child_number = s.sql_child_number
WHERE s.status = 'ACTIVE' AND s.type = 'USER' AND s.last_call_et > 30 AND ROWNUM <= 50`,
      explanation: "30 saniyeden uzun süredir çalışan kullanıcı sorgularını gösterir.",
      expect: "Aynı SQL_ID çok sayıda oturumda görünüyorsa sorun o sorgudadır (indeks/istatistik).",
    },
    {
      title: "Uzun süren işlemler (ilerleme)",
      requires: "catalog",
      sql: `SELECT sid, opname, target, sofar, totalwork,
       ROUND(sofar / NULLIF(totalwork, 0) * 100, 1) AS yuzde, time_remaining AS kalan_sn
FROM v$session_longops
WHERE sofar < totalwork AND ROWNUM <= 50`,
      explanation: "Full scan, sort gibi uzun işlemlerin ilerlemesini gösterir.",
      expect: "Büyük tabloda TABLE SCAN görülmesi indeks eksikliğine işaret edebilir.",
    },
  ],
  tablespace: [
    {
      title: "Tablespace doluluk oranları",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT d.tablespace_name,
         ROUND(d.mb) AS toplam_mb,
         ROUND(d.mb - NVL(f.mb, 0)) AS kullanilan_mb,
         ROUND(NVL(f.mb, 0)) AS bos_mb,
         ROUND((d.mb - NVL(f.mb, 0)) / d.mb * 100, 1) AS doluluk_yuzde,
         ROUND(d.max_mb) AS max_mb
  FROM (SELECT tablespace_name, SUM(bytes) / 1048576 AS mb,
               SUM(GREATEST(maxbytes, bytes)) / 1048576 AS max_mb
        FROM dba_data_files GROUP BY tablespace_name) d
  LEFT JOIN (SELECT tablespace_name, SUM(bytes) / 1048576 AS mb
             FROM dba_free_space GROUP BY tablespace_name) f
    ON f.tablespace_name = d.tablespace_name
  ORDER BY doluluk_yuzde DESC
) WHERE ROWNUM <= 50`,
      explanation: "Her tablespace'in boyutunu ve doluluk yüzdesini gösterir (autoextend üst sınırı MAX_MB).",
      expect: "%90 üzeri ve MAX_MB'ye yakın tablespace kritik: ORA-01653/01654 hataları gelir.",
    },
    {
      title: "Kullanıcının tablespace kotası",
      requires: "any",
      sql: `SELECT tablespace_name, ROUND(bytes / 1048576) AS kullanilan_mb,
       DECODE(max_bytes, -1, 'SINIRSIZ', TO_CHAR(ROUND(max_bytes / 1048576))) AS kota_mb
FROM user_ts_quotas
WHERE ROWNUM <= 50`,
      explanation: "Bağlı kullanıcının tablespace kullanımı ve kotası (DBA yetkisi gerekmez).",
      expect: "KOTA_MB'ye yaklaşılmışsa ORA-01536 hatası alınır.",
    },
  ],
  stats: [
    {
      title: "İstatistiği eski veya hiç olmayan tablolar",
      requires: "any",
      sql: `SELECT * FROM (
  SELECT table_name, num_rows, last_analyzed, stale_stats
  FROM all_tab_statistics
  WHERE owner = 'HBYS' AND object_type = 'TABLE'
    AND (last_analyzed IS NULL OR stale_stats = 'YES' OR last_analyzed < SYSDATE - 30)
  ORDER BY last_analyzed NULLS FIRST
) WHERE ROWNUM <= 100`,
      explanation: "HBYS tablolarından istatistiği hiç toplanmamış, bayat (STALE) veya 30 günden eski olanları listeler.",
      expect: "Sık kullanılan büyük tablolar listede ise yavaşlık sebebi olabilir; DBA istatistik toplamalı.",
    },
    {
      title: "Tablonun istatistik özeti",
      requires: "any",
      sql: `SELECT * FROM (
  SELECT table_name, num_rows, blocks, avg_row_len, last_analyzed
  FROM all_tables
  WHERE owner = 'HBYS'
  ORDER BY num_rows DESC NULLS LAST
) WHERE ROWNUM <= 50`,
      explanation: "HBYS'deki en büyük tabloları (istatistikteki satır sayısıyla) gösterir.",
      expect: "LAST_ANALYZED boş/eski olan büyük tablolar dikkat ister.",
    },
    {
      title: "Bir tablonun indeksleri ve istatistikleri",
      requires: "any",
      sql: `SELECT i.index_name, c.column_name, c.column_position, i.uniqueness, i.status,
       i.num_rows, i.distinct_keys, i.last_analyzed
FROM all_indexes i
JOIN all_ind_columns c ON c.index_owner = i.owner AND c.index_name = i.index_name
WHERE i.table_owner = 'HBYS' AND i.table_name = 'TABLO_ADI'
  AND ROWNUM <= 200
ORDER BY i.index_name, c.column_position`,
      explanation: "TABLO_ADI yerine tabloyu yazın: indeksleri, kolon sıralarını ve durumlarını gösterir.",
      expect: "STATUS = UNUSABLE olan indeks sorgu yavaşlığına ve hatalara yol açar.",
    },
  ],
  size: [
    {
      title: "En büyük segmentler (tablo/indeks/LOB)",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT segment_name, segment_type, tablespace_name, ROUND(bytes / 1048576) AS mb
  FROM dba_segments
  WHERE owner = 'HBYS'
  ORDER BY bytes DESC
) WHERE ROWNUM <= 30`,
      explanation: "HBYS şemasında en çok yer kaplayan segmentler.",
      expect: "LOBSEGMENT'ler büyükse (ör. rapor/görüntü kolonları) ilgili tabloyu dba_lobs ile bulun.",
    },
    {
      title: "Kullanıcı segment boyutları (yetkisiz)",
      requires: "any",
      sql: `SELECT * FROM (
  SELECT segment_name, segment_type, tablespace_name, ROUND(bytes / 1048576) AS mb
  FROM user_segments
  ORDER BY bytes DESC
) WHERE ROWNUM <= 30`,
      explanation: "HBYS kullanıcısıyla bağlıyken kendi segmentlerinin boyutu (DBA gerekmez).",
      expect: "MB sütununa göre en büyük nesneler en üstte.",
    },
  ],
  waits: [
    {
      title: "Şu anki bekleme olayları (özet)",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT event, wait_class, COUNT(*) AS oturum, ROUND(AVG(seconds_in_wait)) AS ort_sn
  FROM v$session
  WHERE wait_class <> 'Idle' AND type = 'USER'
  GROUP BY event, wait_class
  ORDER BY oturum DESC
) WHERE ROWNUM <= 30`,
      explanation: "Şu an aktif oturumların neyi beklediğini gruplar.",
      expect: "enq: TX - row lock contention → kilit; db file sequential/scattered read → disk/sorgu; log file sync → commit yükü.",
    },
    {
      title: "Sistem geneli en çok bekleme",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT event, wait_class, total_waits, ROUND(time_waited / 100) AS toplam_sn,
         ROUND(average_wait * 10, 1) AS ort_ms
  FROM v$system_event
  WHERE wait_class <> 'Idle'
  ORDER BY time_waited DESC
) WHERE ROWNUM <= 20`,
      explanation: "Instance açıldığından beri en çok zaman harcanan bekleme olayları.",
      expect: "En üstteki 2-3 olay darboğazın türünü gösterir (I/O, kilit, ağ, commit).",
    },
  ],
  sessions: [
    {
      title: "Makine/program bazında oturum sayıları",
      requires: "catalog",
      sql: `SELECT * FROM (
  SELECT username, machine, program, status, COUNT(*) AS adet
  FROM v$session
  WHERE type = 'USER'
  GROUP BY username, machine, program, status
  ORDER BY adet DESC
) WHERE ROWNUM <= 50`,
      explanation: "Hangi istemci/programın kaç oturum açtığını gösterir.",
      expect: "Tek makinede çok sayıda INACTIVE oturum oturum sızıntısına işaret eder; 'processes/sessions' sınırına yaklaşılabilir.",
    },
    {
      title: "Oturum sınırı kullanımı",
      requires: "catalog",
      sql: `SELECT resource_name, current_utilization, max_utilization, limit_value
FROM v$resource_limit
WHERE resource_name IN ('sessions', 'processes') AND ROWNUM <= 10`,
      explanation: "Oturum ve süreç sayısının sınırla karşılaştırması.",
      expect: "CURRENT_UTILIZATION, LIMIT_VALUE'ya yakınsa yeni girişler ORA-00018/00020 ile reddedilir.",
    },
    {
      title: "Kendi oturum bilgim",
      requires: "any",
      sql: `SELECT SYS_CONTEXT('USERENV', 'SESSION_USER') AS kullanici,
       SYS_CONTEXT('USERENV', 'SID') AS sid,
       SYS_CONTEXT('USERENV', 'HOST') AS makine,
       SYS_CONTEXT('USERENV', 'DB_NAME') AS veritabani
FROM dual
WHERE ROWNUM <= 1`,
      explanation: "Bağlı olduğunuz kullanıcı, SID ve veritabanı (yetki gerekmez).",
      expect: "Tek satır; doğru veritabanına bağlı olduğunuzu teyit edin.",
    },
  ],
};

const RANK = { any: 0, catalog: 1, dba: 2 } as const;
const LEVEL: Record<DbPrivilege, number> = { dba: 2, catalog: 1, hbys: 0, unknown: 2 };

/** Kategoriye ve yetkiye uygun şablonlar. Yetki yetersizse ve hiç uygun şablon yoksa yine de tümü döner (requires alanıyla). */
export function getSqlTemplates(category: SqlCategory, privilege: DbPrivilege): SqlTemplate[] {
  const all = T[category] ?? [];
  const ok = all.filter((t) => RANK[t.requires] <= LEVEL[privilege]);
  return ok.length ? ok : all;
}

export const SQL_CATEGORIES = Object.keys(T) as SqlCategory[];
