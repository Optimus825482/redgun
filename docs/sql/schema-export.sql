-- ============================================================================
--  KARMED ŞEMA EXPORT — TEK SEFERLİK, SALT-OKUNUR
-- ============================================================================
--  Amaç : Asistanın Karmed Oracle şemasını öğrenmesi için tablo/kolon/ilişki/
--         indeks bilgisini dışa aktarmak.
--  Güvenlik: Bu dosya YALNIZCA SELECT içerir. Hiçbir şeyi değiştirmez,
--            silmez, yazmaz. COMMIT/ROLLBACK yok. Rollback segment yükü minimal.
--
--  KULLANIM (SQL Developer):
--    1. File → Open → bu dosyayı seç
--    2. Bağlantıyı seç (HBYS kullanıcısı veya DBA)
--    3. F5 (Run Script) — tüm sonuçlar tek seferde gelir
--    4. Sonuç ızgarasında sağ tık → Export → "xlsx" veya "csv" olarak kaydet
--    5. Çıkan dosyayı asistana yükle
--
--  SÜRE : Şema büyüklüğüne göre 5–30 saniye. Hiçbir tabloya tam tarama yapmaz
--         (all_* view'ları katalogdan okur, dba_segments hariç).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) ŞEMA SAHİBİNİ BUL (export'tan önce bir kez bak)
-- ----------------------------------------------------------------------------
-- Karmed şemasının adı kuruluma göre değişebilir. Aşağıdaki sorgu, sistem
-- kullanıcıları dışındaki tüm şemaları listeler. Karmed'ın şeması genellikle
-- HBYS, KARMED, KARMEDDB, HASTANE gibi görünür.
-- Bulduğun adı, dosyanın başındaki DEFINE satırına yaz.

SELECT username, account_status, created
FROM all_users
WHERE username NOT IN (
    'SYS','SYSTEM','OUTLN','DIP','ORACLE_OCM','DBSNMP','APPQOSSYS',
    'WMSYS','EXFSYS','CTXSYS','ANONYMOUS','XDB','ORDDATA','ORDPLUGINS',
    'ORDSYS','SI_INFORMTN_SCHEMA','MDSYS','OLAPSYS','MDDATA',
    'SPATIAL_WFS_ADMIN_USR','SPATIAL_CSW_ADMIN_USR','SYSMAN','MGMT_VIEW',
    'FLOWS_FILES','APEX_030200','APEX_PUBLIC_USER','OWBSYS','OWBSYS_AUDIT',
    'SCOTT','HR','OE','PM','IX','SH','BI','XS$NULL','AUDSYS',
    'GSMADMIN_INTERNAL','DVSYS','DVF','LBACSYS','OJVMSYS',
    'REMOTE_SCHEDULER_AGENT','SYSBACKUP','SYSDG','SYSKM','SYSRAC',
    'SYS$UMF','DBSFWUSER','GGSYS','GSMCATUSER','GSMUSER','RDSADMIN',
    'ORACLE_MAINTAINED','PUBLIC'
)
ORDER BY username;

-- ----------------------------------------------------------------------------
--  BURAYI DEĞİŞTİR: şema sahibinin adını yaz
-- ----------------------------------------------------------------------------
DEFINE schema_owner = HBYS


-- ----------------------------------------------------------------------------
-- 1) TABLOLAR (num_rows istatistik tahminidir, kesin değil)
-- ----------------------------------------------------------------------------
SELECT table_name,
       num_rows,
       last_analyzed,
       temporary,
       partitioned
FROM all_tables
WHERE owner = '&&schema_owner'
ORDER BY table_name;


-- ----------------------------------------------------------------------------
-- 2) VIEW'LAR (Karmed iş kurallarının bir kısmı view'larda olabilir)
-- ----------------------------------------------------------------------------
SELECT view_name, text_length
FROM all_views
WHERE owner = '&&schema_owner'
ORDER BY view_name;


-- ----------------------------------------------------------------------------
-- 3) KOLONLAR (tam tip bilgisi — SQL yazmak için en kritik bölüm)
-- ----------------------------------------------------------------------------
SELECT c.table_name,
       c.column_id,
       c.column_name,
       c.data_type,
       c.data_length,
       c.data_precision,
       c.data_scale,
       c.nullable,
       c.data_default,
       c.column_name AS original_name
FROM all_tab_columns c
WHERE c.owner = '&&schema_owner'
ORDER BY c.table_name, c.column_id;


-- ----------------------------------------------------------------------------
-- 4) PRIMARY KEY'LER
-- ----------------------------------------------------------------------------
SELECT cc.table_name,
       cc.constraint_name,
       cc.column_name,
       cc.position
FROM all_cons_columns cc
JOIN all_constraints c
  ON c.owner = cc.owner AND c.constraint_name = cc.constraint_name
WHERE cc.owner = '&&schema_owner'
  AND c.constraint_type = 'P'
ORDER BY cc.table_name, cc.position;


-- ----------------------------------------------------------------------------
-- 5) FOREIGN KEY'LER — JOIN yazmak için ZORUNLU
-- ----------------------------------------------------------------------------
SELECT cc.table_name        AS child_table,
       cc.column_name       AS child_column,
       c.constraint_name    AS fk_name,
       pk.table_name        AS parent_table,
       pcc.column_name      AS parent_column,
       c.delete_rule
FROM all_cons_columns cc
JOIN all_constraints c
  ON c.owner = cc.owner AND c.constraint_name = cc.constraint_name
JOIN all_constraints c_pk
  ON c_pk.owner = c.r_owner AND c_pk.constraint_name = c.r_constraint_name
JOIN all_cons_columns pcc
  ON pcc.owner = c_pk.owner AND pcc.constraint_name = c_pk.constraint_name
 AND pcc.position = cc.position
JOIN all_tables pk
  ON pk.owner = c_pk.owner AND pk.table_name = c_pk.table_name
WHERE cc.owner = '&&schema_owner'
  AND c.constraint_type = 'R'
ORDER BY cc.table_name, cc.position;


-- ----------------------------------------------------------------------------
-- 6) İNDEKSLER (yavaş sorgu teşhisi için)
-- ----------------------------------------------------------------------------
SELECT i.table_name,
       i.index_name,
       i.uniqueness,
       i.index_type,
       ic.column_position,
       ic.column_name
FROM all_indexes i
JOIN all_ind_columns ic
  ON ic.index_owner = i.owner AND ic.index_name = i.index_name
WHERE i.owner = '&&schema_owner'
ORDER BY i.table_name, i.index_name, ic.column_position;


-- ----------------------------------------------------------------------------
-- 7) SEQUENCE'LER (protokol no / defter no üretiminde kullanılır)
-- ----------------------------------------------------------------------------
SELECT sequence_name,
       min_value,
       max_value,
       increment_by,
       cycle_flag,
       order_flag,
       cache_size,
       last_number
FROM all_sequences
WHERE sequence_owner = '&&schema_owner'
ORDER BY sequence_name;


-- ----------------------------------------------------------------------------
-- 8) TRIGGER'LAR (iş kuralları burada saklı olabilir — çok değerli)
-- ----------------------------------------------------------------------------
SELECT trigger_name,
       table_name,
       triggering_event,
       trigger_type,
       status,
       description
FROM all_triggers
WHERE owner = '&&schema_owner'
ORDER BY table_name, trigger_name;


-- ----------------------------------------------------------------------------
-- 9) CHECK CONSTRAINT'LER (veri kuralları)
-- ----------------------------------------------------------------------------
SELECT cc.table_name,
       cc.constraint_name,
       cc.column_name,
       c.search_condition,
       c.status
FROM all_cons_columns cc
JOIN all_constraints c
  ON c.owner = cc.owner AND c.constraint_name = cc.constraint_name
WHERE cc.owner = '&&schema_owner'
  AND c.constraint_type = 'C'
  AND c.search_condition IS NOT NULL
ORDER BY cc.table_name, cc.constraint_name, cc.position;


-- ----------------------------------------------------------------------------
-- 10) TABLO BOYUTLARI (DBA yetkisi gerekir — yetki yoksa hata verir, sorun değil)
-- ----------------------------------------------------------------------------
-- Bu bölüm çalışmazsa dosyanın geri kalanı etkilenmez.
-- Yalnızca tablo boyutlarını görmek için yorumu kaldır.
--
-- SELECT segment_name      AS table_name,
--        segment_type,
--        ROUND(bytes/1024/1024/1024, 2) AS size_gb,
--        tablespace_name
-- FROM dba_segments
-- WHERE owner = '&&schema_owner'
--   AND segment_type = 'TABLE'
-- ORDER BY bytes DESC;


-- ============================================================================
--  EXPORT BİTTİ
--  Sonuçları tek bir Excel/CSV'ye kaydedip asistana yükle.
--  Bu dosya bir kez çalıştırılır. Karmed güncellemesi sonrası tekrar alınır.
-- ============================================================================
