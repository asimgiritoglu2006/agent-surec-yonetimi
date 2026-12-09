"""E-posta gönderimi: ayarlar data/eposta_ayar.json dosyasında (parola dahil, paylaşmayın).
Gmail/Outlook gibi servisler normal parolayla girişe izin vermez; "uygulama şifresi" gerekir."""
import json
import os
import smtplib
import socket
import ssl
import threading
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import formataddr, make_msgid
from pathlib import Path

FILE = Path(os.environ.get('AGENT_DATA_DIR', Path(__file__).resolve().parent / 'data')) / 'eposta_ayar.json'
PRESETS = {
    'gmail': {'label': 'Gmail', 'host': 'smtp.gmail.com', 'port': 587, 'security': 'starttls',
              'help': 'Google hesabında 2 adımlı doğrulama açık olmalı; myaccount.google.com/apppasswords adresinden 16 haneli uygulama şifresi oluşturun.'},
    'outlook': {'label': 'Outlook / Hotmail', 'host': 'smtp-mail.outlook.com', 'port': 587, 'security': 'starttls',
                'help': 'Microsoft hesabında 2 adımlı doğrulama açıkken account.microsoft.com → Güvenlik → Uygulama parolaları.'},
    'yandex': {'label': 'Yandex', 'host': 'smtp.yandex.com', 'port': 465, 'security': 'ssl',
               'help': 'Yandex ID → Güvenlik → Uygulama şifreleri → E-posta.'},
    'ozel': {'label': 'Diğer (kurum sunucusu)', 'host': '', 'port': 587, 'security': 'starttls',
             'help': 'Kurumunuzun bilgi işlem biriminden SMTP sunucu adı ve bağlantı noktasını öğrenin.'},
}
lock = threading.Lock()


# E-posta ayarlarını data/eposta_ayar.json dosyasından okur.
def load():
    try:
        data = json.loads(FILE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        data = {}
    cfg = {'preset': 'gmail', 'host': '', 'port': 587, 'security': 'starttls', 'user': '', 'password': '',
           'sender_name': 'Agent Süreç Yönetimi', 'enabled': False}
    cfg.update({k: v for k, v in data.items() if k in cfg})
    # Eski sürüm: ortam değişkenleri
    if not cfg['host'] and os.getenv('AGENT_SMTP_HOST'):
        cfg.update(host=os.getenv('AGENT_SMTP_HOST'), port=int(os.getenv('AGENT_SMTP_PORT', '587')),
                   user=os.getenv('AGENT_SMTP_USER', os.getenv('AGENT_SMTP_FROM', '')),
                   password=os.getenv('AGENT_SMTP_PASSWORD', ''), enabled=True, preset='ozel')
    return cfg


def public():
    """Arayüze giden ayarlar: parola asla gönderilmez."""
    c = load()
    return {**{k: c[k] for k in ('preset', 'host', 'port', 'security', 'user', 'sender_name', 'enabled')},
            'has_password': bool(c['password']), 'presets': PRESETS, 'ready': ready()}


# E-posta gönderimine hazır mı (sunucu, adres ve uygulama şifresi var mı)?
def ready():
    c = load()
    return bool(c['enabled'] and c['host'] and c['user'] and c['password'])


# E-posta ayarları sayfasından gelen bilgileri doğrulayıp kaydeder.
def save(body):
    c = load()
    preset = body.get('preset', c['preset'])
    if preset not in PRESETS:
        raise ValueError('Geçersiz e-posta servisi.')
    c['preset'] = preset
    if preset != 'ozel':
        c.update(host=PRESETS[preset]['host'], port=PRESETS[preset]['port'], security=PRESETS[preset]['security'])
    else:
        c['host'] = str(body.get('host', '')).strip()[:120]
        try:
            c['port'] = int(body.get('port', 587))
        except (TypeError, ValueError):
            raise ValueError('Bağlantı noktası sayı olmalı (ör. 587).')
        c['security'] = body.get('security') if body.get('security') in ('starttls', 'ssl') else 'starttls'
    user = str(body.get('user', '')).strip()[:120]
    if user and ('@' not in user or ' ' in user):
        raise ValueError('Geçerli bir e-posta adresi girin.')
    c['user'] = user
    if body.get('password'):
        c['password'] = str(body['password']).replace(' ', '')[:200]   # Google şifreyi boşluklu gösterir
    c['sender_name'] = str(body.get('sender_name', c['sender_name'])).strip()[:80] or 'Agent Süreç Yönetimi'
    c['enabled'] = bool(body.get('enabled', True))
    if c['enabled'] and not (c['host'] and c['user'] and c['password']):
        raise ValueError('Sunucu, e-posta adresi ve uygulama şifresi gerekli.')
    with lock:
        FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = FILE.with_suffix('.tmp')
        tmp.write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(FILE)


def send(msg):
    """EmailMessage gönderir; From/Message-ID eklenir. Hataları anlaşılır Türkçe mesajla ValueError yapar."""
    c = load()
    if not ready():
        raise ValueError('E-posta ayarlanmamış. Yönetim → E-posta ayarları sayfasından hesabınızı tanımlayın.')
    if 'From' in msg:
        del msg['From']
    msg['From'] = formataddr((c['sender_name'], c['user']))
    if 'Message-ID' not in msg:
        msg['Message-ID'] = make_msgid(domain=c['user'].split('@')[-1])
    if 'X-Unsent' in msg:
        del msg['X-Unsent']
    ctx = ssl.create_default_context()
    try:
        if c['security'] == 'ssl':
            client = smtplib.SMTP_SSL(c['host'], c['port'], timeout=20, context=ctx)
        else:
            client = smtplib.SMTP(c['host'], c['port'], timeout=20)
            client.starttls(context=ctx)
        with client:
            try:
                client.login(c['user'], c['password'])
            except smtplib.SMTPServerDisconnected:
                # Gmail, yanlış adres/şifrede bağlantıyı doğrudan kapatabiliyor
                raise smtplib.SMTPAuthenticationError(535, b'disconnected during login') from None
            client.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        raise ValueError('E-posta hesabına giriş yapılamadı: adres ya da uygulama şifresi yanlış. Normal parola değil, "uygulama şifresi" kullanın. '
                         + PRESETS.get(c['preset'], PRESETS['ozel'])['help']) from None
    except smtplib.SMTPRecipientsRefused:
        raise ValueError('Alıcı adresi e-posta sunucusu tarafından reddedildi. Adresi kontrol edin.') from None
    except (socket.gaierror, socket.timeout, TimeoutError, ConnectionError, OSError) as exc:
        if isinstance(exc, smtplib.SMTPException):
            raise ValueError(f'E-posta gönderilemedi: {exc}') from None
        raise ValueError(f'E-posta sunucusuna ({c["host"]}:{c["port"]}) bağlanılamadı. İnternet bağlantısını ve sunucu adını kontrol edin.') from None
    except smtplib.SMTPException as exc:
        raise ValueError(f'E-posta gönderilemedi: {exc}') from None


# Deneme e-postası gönderir.
def test(to):
    to = str(to or '').strip() or load()['user']
    msg = EmailMessage(policy=SMTP)
    msg['To'] = to
    msg['Subject'] = 'Agent | Deneme e-postası'
    msg.set_content('Bu e-posta Agent süreç yönetimi uygulamasının e-posta ayarlarını denemek için gönderildi.\n\n'
                    'Bu mesajı görüyorsanız firmaya giden bildirimler de bu hesaptan gönderilecektir.')
    send(msg)
    return {'ok': True, 'message': f'Deneme e-postası {to} adresine gönderildi. Gelen kutusunu (ve gereksiz klasörünü) kontrol edin.'}


def notice_mail(to_list, firm, project, items, sender_note=''):
    """Firmaya revizyon/eksiklik bildirimi."""
    msg = EmailMessage(policy=SMTP)
    msg['To'] = ', '.join(to_list)
    msg['Subject'] = f'Agent | {project} başvurusu için eksiklik bildirimi'
    lines = '\n'.join(f'  • {t}' for t in items)
    msg.set_content(f'Sayın {firm} yetkilisi,\n\n{project} başvurunuzun incelemesinde aşağıdaki eksiklikler tespit edilmiştir:\n\n'
                    f'{lines}\n\nEksikleri tamamlayıp Agent portalı üzerinden yanıt vermenizi rica ederiz.'
                    f'{chr(10) * 2 + sender_note if sender_note else ""}\n\nSaygılarımızla,\nTeknopark Yönetici Şirketi')
    send(msg)
