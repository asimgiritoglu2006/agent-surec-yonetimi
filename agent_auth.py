"""Yerel kullanıcılar, parola doğrulama ve süreli oturumlar."""
import hashlib, hmac, secrets, time, threading
from http.cookies import SimpleCookie

DDL = "CREATE TABLE IF NOT EXISTS agent_users (username VARCHAR(64) PRIMARY KEY, role VARCHAR(12) NOT NULL, salt VARCHAR(64) NOT NULL, digest VARCHAR(128) NOT NULL)"
GRANTS = "CREATE TABLE IF NOT EXISTS agent_access (username VARCHAR(64) NOT NULL, application_id BIGINT NOT NULL, PRIMARY KEY(username,application_id))"
ROLES = ('staff', 'firm', 'accounting', 'reviewer', 'approver', 'admin')
SCOPED_ROLES = ('firm', 'accounting', 'reviewer', 'approver')
ROLE_LABELS = {'staff': 'Kontrol personeli', 'firm': 'Firma yetkilisi', 'accounting': 'Muhasebe',
               'reviewer': 'Hakem', 'approver': 'Onay yetkilisi', 'admin': 'Sistem yöneticisi'}
MIN_PASSWORD = 8
SESSION_SECONDS = 8 * 3600
FAIL_LIMIT, FAIL_WINDOW = 8, 300          # kullanıcı başına: 5 dakikada 8 hatalı deneme
GLOBAL_LIMIT = 100                         # tüm sunucu: 5 dakikada 100 hatalı deneme

lock = threading.RLock()
SESSION_FILE = None   # server.py başlangıçta data/oturumlar.json olarak ayarlar


class _Sessions(dict):
    """Oturumlar: diskte yalnızca anahtarın SHA-256 özeti saklanır; sunucu yeniden başlasa da oturum sürer."""
    @staticmethod
    # Oturum anahtarının SHA-256 özeti (dosyada anahtarın kendisi tutulmaz).
    def _h(key):
        return key if (isinstance(key, str) and len(key) == 64 and key in dict.keys(sessions_ref())) else hashlib.sha256(str(key).encode()).hexdigest()

    def __getitem__(self, k): return dict.__getitem__(self, self._h(k))
    def get(self, k, d=None): return dict.get(self, self._h(k), d)
    def __contains__(self, k): return dict.__contains__(self, self._h(k))
    def __setitem__(self, k, v): dict.__setitem__(self, self._h(k), tuple(v)); self._save()
    def __delitem__(self, k): dict.__delitem__(self, self._h(k)); self._save()
    def pop(self, k, *d):
        r = dict.pop(self, self._h(k), *d); self._save(); return r

    # Oturumları data/oturumlar.json dosyasına yazar.
    def _save(self):
        if not SESSION_FILE:
            return
        import json, os
        now = time.time()
        data = {k: list(v) for k, v in dict.items(self) if v[2] > now}
        tmp = str(SESSION_FILE) + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(data, f)
        os.replace(tmp, SESSION_FILE)

    # Sunucu açılışında kayıtlı oturumları yükler; süresi dolanları atar.
    def load(self, path):
        global SESSION_FILE
        import json
        SESSION_FILE = path
        try:
            with open(path, encoding='utf-8') as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = {}
        now = time.time()
        for k, v in data.items():
            if isinstance(v, list) and len(v) == 4 and v[2] > now:
                dict.__setitem__(self, k, (v[0], v[1], v[2], bool(v[3])))


sessions = _Sessions()   # anahtar özeti -> (kullanıcı, rol, bitiş (time.time), parola_değişmeli)
sessions_ref = lambda: sessions
failures = {}   # kullanıcı adı -> [hatalı deneme zamanları]


# Parolayı PBKDF2 (600.000 tur) ile özetler; parola düz metin saklanmaz.
def _digest(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600000).hex()


# Parola en az 8 karakter mi?
def _check_password(password):
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"Parola en az {MIN_PASSWORD} karakter olmalı.")
    if len(password) > 256:
        raise ValueError("Parola çok uzun.")


# Kullanıcı adı kurallara uygun mu (harf, rakam, _ . -)?
def _check_name(name):
    if not name or not name.isascii() or not name.replace('_', '').isalnum() or len(name) > 64:
        raise ValueError("Kullanıcı adı yalnızca harf, rakam ve alt çizgi içerebilir.")


# Yeni hesap oluşturur; firma/hakem/muhasebe/onay rollerine başvuru atar.
def provision(con, name, password, role, ids=()):
    name = name.strip().lower()
    _check_name(name)
    _check_password(password)
    if role not in ROLES:
        raise ValueError("Geçersiz hesap türü.")
    ids = sorted({int(i) for i in ids})
    if role in SCOPED_ROLES and not ids:
        raise ValueError("Bu hesap türü için en az bir başvuru seçin.")
    for ident in ids:
        if not con.execute("SELECT id FROM records WHERE id=?", (ident,)).fetchone():
            raise ValueError("Başvuru bulunamadı.")
    if con.execute("SELECT username FROM agent_users WHERE username=?", (name,)).fetchone():
        raise ValueError("Kullanıcı adı zaten kayıtlı.")
    salt = secrets.token_hex(16)
    con.execute("INSERT INTO agent_users (username,role,salt,digest) VALUES (?,?,?,?)", (name, role, salt, _digest(password, salt)))
    if role in SCOPED_ROLES:
        for ident in ids:
            con.execute("INSERT INTO agent_access (username,application_id) VALUES (?,?)", (name, ident))


def login(con, name, password):
    """(oturum_anahtarı, parola_değişmeli) veya (None, hata_mesajı) döndürür."""
    name = str(name).strip().lower()[:64]
    now = time.monotonic()
    with lock:
        for k in list(failures):
            failures[k] = [t for t in failures[k] if now - t < FAIL_WINDOW]
            if not failures[k]:
                del failures[k]
        if len(failures.get(name, [])) >= FAIL_LIMIT or sum(map(len, failures.values())) >= GLOBAL_LIMIT:
            return None, "Çok sayıda hatalı deneme. Birkaç dakika sonra tekrar deneyin."
    row = con.execute("SELECT username,role,salt,digest FROM agent_users WHERE username=?", (name,)).fetchone()
    check = _digest(password, row['salt'] if row else '00' * 16)
    if not row or not hmac.compare_digest(check, row['digest']):
        with lock:
            failures.setdefault(name, []).append(now)
        return None, "Kullanıcı adı veya parola hatalı."
    must_change = row['username'] == 'admin' and password == 'admin'   # yalnızca varsayılan parola
    key = secrets.token_urlsafe(32)
    wall = time.time()
    with lock:
        failures.pop(name, None)
        for k in [k for k, v in dict.items(sessions) if v[2] <= wall]:
            dict.__delitem__(sessions, k)
        sessions[key] = (row['username'], row['role'], wall + SESSION_SECONDS, must_change)
    return key, must_change


# Tarayıcı çerezindeki oturum anahtarından kullanıcıyı bulur.
def session(cookie):
    try:
        parsed = SimpleCookie(); parsed.load(cookie or ''); key = parsed['agent_sid'].value
    except Exception:
        return None, None
    with lock:
        val = sessions.get(key)
        return (key, val) if val and val[2] > time.time() else (None, None)


# Eski parolayı doğrulayıp yenisini kaydeder.
def change_password(con, key, old, new):
    with lock:
        val = sessions.get(key)
    if not val:
        raise ValueError("Oturum sona erdi. Yeniden giriş yapın.")
    row = con.execute("SELECT salt,digest FROM agent_users WHERE username=?", (val[0],)).fetchone()
    if not row or not hmac.compare_digest(_digest(old, row['salt']), row['digest']):
        raise ValueError("Mevcut parola hatalı.")
    _check_password(new)
    if new == old:
        raise ValueError("Yeni parola eskisinden farklı olmalı.")
    salt = secrets.token_hex(16)
    con.execute("UPDATE agent_users SET salt=?,digest=? WHERE username=?", (salt, _digest(new, salt), val[0]))
    with lock:
        # Kullanıcının diğer oturumlarını kapat, bu oturumu sürdür.
        own = hashlib.sha256(key.encode()).hexdigest()
        for k in [k for k, v in dict.items(sessions) if v[0] == val[0] and k != own]:
            dict.__delitem__(sessions, k)
        sessions[key] = (val[0], val[1], val[2], False)


# Kullanıcının açık oturumlarını kapatır (parola sıfırlama/silme sonrası).
def drop_sessions(username):
    with lock:
        for k in [k for k, v in dict.items(sessions) if v[0] == username]:
            dict.__delitem__(sessions, k)
        sessions._save()


# Kullanıcılar sayfası için hesap listesi (rol, e-posta, atanmış başvurular).
def list_users(con):
    access = {}
    for r in con.execute("SELECT username,application_id FROM agent_access").fetchall():
        access.setdefault(r['username'], []).append(r['application_id'])
    return [{"username": r['username'], "role": r['role'], "email": r['email'] or '', "applications": sorted(access.get(r['username'], []))}
            for r in con.execute("SELECT username,role,email FROM agent_users ORDER BY username").fetchall()]


# E-posta adresi biçimi geçerli mi?
def _check_email(email):
    email = str(email or '').strip()[:200]
    if email and (email.count('@') != 1 or ' ' in email or '.' not in email.split('@')[1]):
        raise ValueError("Geçerli bir e-posta adresi girin (veya boş bırakın).")
    return email or None


def manage(con, actor, body):
    """Sistem yöneticisi işlemleri: create / reset / delete / access."""
    action = body.get("action")
    name = str(body.get("username", "")).strip().lower()
    if action == "create":
        email = _check_email(body.get("email"))
        provision(con, name, str(body.get("password", "")), body.get("role"), body.get("applications") or [])
        con.execute("UPDATE agent_users SET email=? WHERE username=?", (email, name))
        return
    row = con.execute("SELECT role FROM agent_users WHERE username=?", (name,)).fetchone()
    if not row:
        raise ValueError("Kullanıcı bulunamadı.")
    if action == "reset":
        password = str(body.get("password", ""))
        _check_password(password)
        salt = secrets.token_hex(16)
        con.execute("UPDATE agent_users SET salt=?,digest=? WHERE username=?", (salt, _digest(password, salt), name))
        drop_sessions(name)
    elif action == "delete":
        if name == actor:
            raise ValueError("Kendi hesabınızı silemezsiniz.")
        if row['role'] == 'admin' and con.execute("SELECT COUNT(*) AS n FROM agent_users WHERE role='admin'").fetchone()['n'] <= 1:
            raise ValueError("Son sistem yöneticisi silinemez.")
        con.execute("DELETE FROM agent_access WHERE username=?", (name,))
        con.execute("DELETE FROM document_access WHERE username=?", (name,))
        con.execute("DELETE FROM agent_users WHERE username=?", (name,))
        drop_sessions(name)
    elif action == "email":
        con.execute("UPDATE agent_users SET email=? WHERE username=?", (_check_email(body.get("email")), name))
    elif action == "access":
        if row['role'] not in SCOPED_ROLES:
            raise ValueError("Bu hesap türü başvuruya bağlanmaz.")
        ids = sorted({int(i) for i in body.get("applications") or []})
        if not ids:
            raise ValueError("En az bir başvuru seçin.")
        for ident in ids:
            if not con.execute("SELECT id FROM records WHERE id=?", (ident,)).fetchone():
                raise ValueError("Başvuru bulunamadı.")
        con.execute("DELETE FROM agent_access WHERE username=?", (name,))
        for ident in ids:
            con.execute("INSERT INTO agent_access (username,application_id) VALUES (?,?)", (name, ident))
    else:
        raise ValueError("Geçersiz işlem.")


def prepare_local_admin(con):
    """Hiç sistem yöneticisi yoksa admin/admin oluşturur (ilk girişte parola değişimi istenir).
    Var olan hesapların parolasına asla dokunmaz."""
    if con.execute("SELECT username FROM agent_users WHERE role='admin'").fetchone():
        return
    salt = secrets.token_hex(16)
    if con.execute("SELECT username FROM agent_users WHERE username='admin'").fetchone():
        con.execute("UPDATE agent_users SET role='admin' WHERE username='admin'")
    else:
        con.execute("INSERT INTO agent_users (username,role,salt,digest) VALUES (?,?,?,?)", ("admin", "admin", salt, _digest("admin", salt)))
