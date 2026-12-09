"""WAMP/MySQL bağlantı kontrolü. Kullanım:  python mysql_kontrol.py
agent_ayar.json içinde "db": "mysql" olmalıdır (örnek: agent_ayar.ornek.json)."""
import sys

import server

cfg = server.CONFIG
ok_all = True


# Kontrol sonucunu [OK] / [HATA] olarak yazdırır.
def say(ok, msg):
    global ok_all
    ok_all = ok_all and ok
    print(("[OK]    " if ok else "[HATA]  ") + msg)


print(f"Ayarlar: db={cfg['db']} · {cfg['user']}@{cfg['host']}:{cfg['port']} · veritabanı={cfg['database']}\n")
if cfg["db"] != "mysql":
    raise SystemExit('agent_ayar.json içinde "db": "mysql" yazmıyor. agent_ayar.ornek.json dosyasını agent_ayar.json adıyla kopyalayın.')
try:
    import pymysql
    say(True, f"pymysql sürücüsü kurulu (sürüm {getattr(pymysql, '__version__', '?')})")
except ImportError:
    raise SystemExit("[HATA]  pymysql kurulu değil. Şunu çalıştırın:  python -m pip install pymysql")
try:
    raw = server.mysql_connect(with_database=False)
    cur = raw.cursor(); cur.execute("SELECT VERSION()"); version = list(cur.fetchone().values())[0]; raw.close()
    say(True, f"MySQL sunucusuna bağlanıldı (sürüm {version})")
except RuntimeError as exc:
    raise SystemExit(f"[HATA]  {exc}")
try:
    server.initialize()
    say(True, f"'{cfg['database']}' veritabanı ve tablolar hazır")
    with server.db() as con:
        tables = sorted(list(r.values())[0] for r in con.execute("SHOW TABLES").fetchall())
        say(True, "Tablolar: " + ", ".join(tables))
        con.execute("INSERT OR REPLACE INTO app_kv (`key`,`value`) VALUES (?,?)", ("kontrol", "ok"))
    with server.db() as con:
        back = con.execute("SELECT `value` FROM app_kv WHERE `key`='kontrol'").fetchone()
        con.execute("DELETE FROM app_kv WHERE `key`='kontrol'")
    say(bool(back) and back["value"] == "ok", "Yazma ve okuma testi")
    with server.db() as con:
        row = con.execute("SHOW VARIABLES LIKE 'max_allowed_packet'").fetchone()
    size = int(list(row.values())[1]) if row else 0
    say(size >= 16 * 1024 * 1024, f"max_allowed_packet = {size // (1024 * 1024)} MB" +
        ("" if size >= 16 * 1024 * 1024 else "  (10 MB'lık belge/görseller için en az 16 MB önerilir; my.ini içinde artırın)"))
except RuntimeError as exc:
    say(False, str(exc))
except Exception as exc:  # beklenmeyen SQL hatası
    say(False, f"Beklenmeyen hata: {exc}")
print("\n" + ("Her şey hazır. phpMyAdmin'de görmek için: http://localhost/phpmyadmin  ->  '" + cfg["database"] + "' veritabanı."
              if ok_all else "Yukarıdaki [HATA] satırlarını düzeltip komutu tekrar çalıştırın."))
sys.exit(0 if ok_all else 1)
