"""Mevcut SQLite verilerini (data/agent.db) MySQL'e kopyalar. Kullanım:  python tasi_mysql.py
Önce agent_ayar.json ile MySQL'i ayarlayın ve python mysql_kontrol.py ile kontrol edin. SQLite dosyası silinmez.
MySQL'de aynı kimlikle bulunan kayıtların üzerine YAZILMAZ; yalnızca eksik satırlar eklenir."""
import sqlite3

import server

if server.CONFIG["db"] != "mysql":
    raise SystemExit('agent_ayar.json içinde "db": "mysql" yazmıyor. Önce MySQL ayarını yapın.')
src_path = server.DATA / "agent.db"
if not src_path.exists():
    raise SystemExit(f"Kaynak bulunamadı: {src_path}. Taşınacak SQLite verisi yok.")
try:
    server.initialize()
except RuntimeError as exc:
    raise SystemExit(f"Veritabanı hazırlanamadı: {exc}")
src = sqlite3.connect(src_path)
total = 0
for table in ("documents", "records", "spaces", "reviewer_pool", "app_kv", "agent_runs", "agent_tasks", "document_revisions",
              "agent_users", "agent_access", "role_actions", "document_access"):
    try:
        cur = src.execute(f"SELECT * FROM {table}")
    except sqlite3.OperationalError:
        print(f"{table}: SQLite'ta yok, atlandı")
        continue
    cols = [d[0] for d in cur.description]
    rows = cur.fetchall()
    if not rows:
        print(f"{table}: boş")
        continue
    sql = (f"INSERT IGNORE INTO {table} ({','.join('`' + c + '`' for c in cols)}) "
           f"VALUES ({','.join('?' * len(cols))})")
    try:
        with server.db() as con:
            con.executemany(sql, rows)
    except RuntimeError as exc:
        raise SystemExit(f"{table}: aktarılamadı: {exc}")
    total += len(rows)
    print(f"{table}: {len(rows)} satır incelendi (MySQL'de zaten olanlar korunur, yalnızca eksikler eklenir)")
print(f"\nToplam {total} satır MySQL'e kopyalandı. SQLite dosyası olduğu gibi duruyor (yedek).")
