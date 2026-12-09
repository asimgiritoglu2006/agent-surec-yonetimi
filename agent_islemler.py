"""Başvuru işlemleri: belge paylaşımı, aylık form (Excel), portal CSV aktarımı ve revizyon e-postası."""
import csv
import io
import json
import re
from email import message_from_bytes
from email.message import EmailMessage
from email.policy import SMTP

from openpyxl import Workbook

DDL = ("CREATE TABLE IF NOT EXISTS document_access (doc VARCHAR(32) NOT NULL, username VARCHAR(64) NOT NULL, "
       "PRIMARY KEY(doc,username))")

# Bir kullanıcının görebileceği belgeler: belge ona paylaşılmış VE kullanıcı o başvuruya atanmış olmalı.
_SHARED_JOIN = ("FROM documents d "
                "JOIN document_access v ON v.doc=d.id "
                "JOIN agent_access a ON a.application_id=d.application_id AND a.username=v.username "
                "WHERE v.username=?")

MONTHLY_ITEMS = [('report', 'Faaliyet raporu'), ('staff', 'Personel/proje formu'), ('hours', 'Bölge dışı süre'),
                 ('sgk', 'SGK'), ('muhtasar', 'Muhtasar'), ('tahakkuk', 'Tahakkuk')]
HISTORY_FIELDS = ('at', 'refStaff', 'sentStaff', 'refHours', 'sentHours', 'result')
EMAIL_RE = re.compile(r'[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+')


# ---------- Belge paylaşımı ----------
def scoped(con, user):
    """Kullanıcıya paylaşılmış belgelerin listesi (metin olmadan)."""
    rows = con.execute("SELECT d.id,d.name,d.application_id " + _SHARED_JOIN, (user,)).fetchall()
    return [dict(r) for r in rows]


def read_shared(con, user, doc):
    """Paylaşılmış tek bir belgenin adı ve çıkarılmış metni; erişim yoksa None."""
    return con.execute("SELECT d.name,d.text " + _SHARED_JOIN + " AND d.id=?", (user, doc)).fetchone()


def grant(con, doc, user, allow):
    """Belgeyi kullanıcıya aç (allow=True) veya erişimi kaldır."""
    row = con.execute("SELECT d.id FROM documents d "
                      "JOIN agent_access a ON a.application_id=d.application_id "
                      "JOIN agent_users u ON u.username=a.username "
                      "WHERE d.id=? AND u.username=?", (doc, user)).fetchone()
    if not row:
        raise ValueError("Kullanıcı bu başvuruya atanmamış veya belge bulunamadı.")
    con.execute("DELETE FROM document_access WHERE doc=? AND username=?", (doc, user))
    if allow:
        con.execute("INSERT INTO document_access VALUES (?,?)", (doc, user))


def record(con, ident):
    """Başvurunun ayrıntı verisi (records.data JSON)."""
    r = con.execute("SELECT data FROM records WHERE id=?", (ident,)).fetchone()
    if not r:
        raise ValueError("Başvuru bulunamadı.")
    return json.loads(r['data'])


# ---------- Aylık form (Excel) ----------
def monthly(r, period):
    """Seçilen dönemin teslim durumu ve personel/süre karşılaştırmaları: iki sayfalı biçimli Excel."""
    import cikti
    if not re.fullmatch(r'\d{4}-(0[1-9]|1[0-2])', period):
        raise ValueError("Dönem seçin.")
    m = r.get('monthly', {}).get(period)
    if m is None:
        raise ValueError("Bu başvuru için bu ay açılmamış.")
    book = Workbook()
    subtitle = f"{r['name']} · {r['project']} · Dönem {period}"
    cikti.add_table_sheet(book, 'Aylık faaliyet', 'Aylık faaliyet formu', ['Alan', 'Değer'], [
        ['Firma', r['name']], ['Proje', r['project']], ['Dönem', period],
        ['Dönem kilidi', m.get('locked') or 'Açık'],
        ['Hareketsizlik beyanı', 'Var' if m.get('noActivity') else 'Yok'],
        *[[label, 'Teslim edildi' if m.get(key) else 'Teslim işaretlenmemiş'] for key, label in MONTHLY_ITEMS],
    ], subtitle, widths=[30, 50], first=True)
    cikti.add_table_sheet(book, 'Personel ve süre', 'Personel ve bölge dışı süre karşılaştırması',
                          ['Teslim tarihi', 'Referans personel', 'Beyan personel', 'Referans dış saat', 'Beyan dış saat', 'Sonuç'],
                          [[h.get(k) for k in HISTORY_FIELDS] for h in m.get('deliveryHistory', [])], subtitle,
                          widths=[18, 18, 16, 18, 16, 24])
    buf = io.BytesIO()
    book.save(buf)
    return buf.getvalue()


# ---------- Portal CSV ----------
def exchange(records):
    """Firma;Proje;Tür biçiminde, Excel uyumlu (BOM'lu) CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=';')
    writer.writerow(['Firma', 'Proje', 'Tür'])
    for r in records:
        fields = [r[k] for k in ('name', 'project', 'type')]
        if any(str(v).lstrip().startswith(('=', '+', '-', '@')) for v in fields):
            raise ValueError('Elektronik tablo formülü ile başlayan alan dışa aktarılamaz.')
        writer.writerow(fields)
    return buf.getvalue().encode('utf-8-sig')


# ---------- Revizyon e-postası ----------
def notice(r, recipient):
    """Açık revizyon maddelerini içeren, gönderilmemiş (X-Unsent) EML taslağı."""
    if not EMAIL_RE.fullmatch(recipient):
        raise ValueError("Geçerli bir alıcı adresi girin.")
    # YYYY-AA-GG tarihini GG.AA.YYYY biçimine çevirir.
    def tr_date(v):
        m = re.fullmatch(r'(\d{4})-(\d{2})-(\d{2})', str(v or ''))
        return f'{m[3]}.{m[2]}.{m[1]}' if m else (v or 'Belirlenmedi')
    items = [f"{x.get('text', '')} · Son tarih: {tr_date(x.get('due'))}"
             for x in r.get('revisions', []) if not x.get('resolved')]
    if not items:
        raise ValueError("Bu başvuruda açık revizyon maddesi yok.")
    msg = EmailMessage(policy=SMTP)
    msg['To'] = recipient
    msg['Subject'] = 'Agent | Başvuru revizyonu'
    msg['X-Unsent'] = '1'
    msg.set_content(r['project'] + ' başvurusu için düzeltme bekleniyor:\n\n' + '\n'.join(items))
    return msg.as_bytes()


def send_notice(r, recipient):
    """Revizyon taslağını E-posta ayarları sayfasında tanımlı hesap üzerinden gönderir."""
    import eposta
    eposta.send(message_from_bytes(notice(r, recipient), policy=SMTP))
