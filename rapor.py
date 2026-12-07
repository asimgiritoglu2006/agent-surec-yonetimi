"""Raporlar: başvuru listesi (ekran/Excel) ve Firma;Proje;Tür CSV içe aktarımı."""
import csv
import io
import json

HEADERS = ['Firma', 'Proje', 'Aşama', 'Durum', 'Son tarih', 'Dönem']
STAGES = ['Önbaşvuru', 'Tam başvuru', 'Ön inceleme', 'Hakem / karar', 'Tahsis', 'Firma kabulü', 'Aylık kontrol', 'Proje bitirme']
CSV_HEADER = ['Firma', 'Proje', 'Tür']
CSV_TYPES = ('Ar-Ge', 'Kuluçka')
CSV_MAX_ROWS = 200


def report(con, firm='', project='', month=''):
    """Firma/proje metni ve dönem (YYYY-AA) ile süzülmüş başvuru satırları."""
    out = []
    for r in con.execute("SELECT name,project,stage,status,due,data FROM records ORDER BY `position`").fetchall():
        if firm.casefold() not in r['name'].casefold() or project.casefold() not in r['project'].casefold():
            continue
        periods = json.loads(r['data']).get('monthly', {})
        if month and month not in periods:
            continue
        out.append([r['name'], r['project'], STAGES[r['stage']], r['status'], r['due'], month or ', '.join(sorted(periods))])
    return out


def workbook(rows, subtitle=""):
    """Rapor satırlarından biçimli Excel tablosu."""
    import cikti
    return cikti.table_xlsx("Başvuru raporu", HEADERS, rows, "Başvurular", subtitle, widths=[30, 42, 18, 20, 14, 22])


def pdf(rows, subtitle=""):
    """Rapor satırlarından yatay A4 PDF."""
    import cikti
    return cikti.table_pdf("Başvuru raporu", HEADERS, rows, subtitle, col_widths=(50, 70, 30, 34, 26, 40))


def parse_csv(data):
    """Firma;Proje;Tür CSV'sini doğrular; [[firma, proje, tür], ...] döndürür. Hatalı satırda ValueError."""
    rows = csv.DictReader(io.StringIO(data.lstrip('\ufeff')), delimiter=';')
    if rows.fieldnames != CSV_HEADER:
        raise ValueError('Başlık Firma;Proje;Tür olmalı.')
    out, seen = [], set()
    for line, row in enumerate(rows, 2):
        values = [(row.get(k) or '').strip() for k in CSV_HEADER]
        valid = (None not in row and all(values) and len(values[0]) <= 100 and len(values[1]) <= 160
                 and values[2] in CSV_TYPES and len(out) < CSV_MAX_ROWS)
        if not valid:
            raise ValueError(f'{line}. satır geçersiz (en fazla {CSV_MAX_ROWS} kayıt).')
        if any(v.startswith(('=', '+', '-', '@')) for v in values[:2]):
            raise ValueError(f'{line}. satır "=", "+", "-" veya "@" ile başlıyor; elektronik tablo formülü olarak çalışabileceği için kabul edilmez.')
        key = (values[0].casefold(), values[1].casefold())
        if key in seen:
            raise ValueError(f'{line}. satır yineleniyor.')
        seen.add(key)
        out.append(values)
    if not out:
        raise ValueError('Aktarılacak satır yok.')
    return out
