"""Yapay zekâ sağlayıcıları: Google Gemini, Groq ve yerel Ollama.
Sıra Gemini → Groq → Ollama'dır; biri kota/hız sınırı/bağlantı hatası verirse sıradaki denenir.
Arayüze hiçbir zaman servis yanıt gövdesi, başlıklar veya anahtar döndürülmez."""
import json
import os
import re
import ssl
import threading
import urllib.error
import urllib.request
from pathlib import Path

ORDER = ['gemini', 'groq', 'ollama']
LABELS = {'gemini': 'Google Gemini', 'groq': 'Groq', 'ollama': 'Ollama (yerel)'}
DEFAULTS = {'gemini': 'gemini-3.5-flash-lite', 'groq': 'qwen/qwen3.8-27b', 'ollama': 'qwen2.5:7b'}
NEEDS_KEY = {'gemini': True, 'groq': True, 'ollama': False}
KEY_LINKS = {'gemini': 'https://aistudio.google.com/apikey', 'groq': 'https://console.groq.com/keys', 'ollama': 'https://ollama.com/download'}
OLLAMA_URL = os.environ.get('OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
TIMEOUT = {'gemini': 120, 'groq': 120, 'ollama': 600}
SETTINGS_FILE = Path(os.environ.get('AGENT_DATA_DIR', Path(__file__).resolve().parent / 'data')) / 'ai_ayar.json'

# Bazı servisler (ör. Groq/Cloudflare) Python'un varsayılan istemci kimliğini bot sayıp 403 döndürür.
USER_AGENT = 'Agent/1.0 (Teknopark surec yonetimi)'
lock = threading.RLock()
_cfg = {p: {'key': '', 'model': DEFAULTS[p], 'enabled': p != 'ollama', 'tested': False} for p in ORDER}


class ProviderError(ValueError):
    """retry=True: sıradaki sağlayıcı denenebilir (kota, hız sınırı, ağ, sunucu hatası)."""
    def __init__(self, message, retry=True):
        super().__init__(message)
        self.retry = retry


# ---------- Ayarlar ----------
def load_settings():
    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        data = {}
    with lock:
        for p in ORDER:
            item = data.get(p) if isinstance(data.get(p), dict) else {}
            c = _cfg[p]
            c['key'] = str(item.get('key', c['key']))
            c['model'] = str(item.get('model', c['model'])) or DEFAULTS[p]
            c['enabled'] = bool(item.get('enabled', c['enabled']))
        for p, env in (('gemini', 'GEMINI_API_KEY'), ('groq', 'GROQ_API_KEY')):
            if os.environ.get(env):
                _cfg[p]['key'] = os.environ[env]


# Ayarları dosyaya kaydeder.
def _save():
    SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
    data = {p: {k: _cfg[p][k] for k in ('key', 'model', 'enabled')} for p in ORDER}
    tmp = SETTINGS_FILE.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, indent=2), encoding='utf-8')
    tmp.replace(SETTINGS_FILE)


# Sağlayıcı adı, anahtar ve model biçimini doğrular.
def validate_config(provider, key, model):
    if provider not in ORDER:
        raise ValueError('Geçersiz sağlayıcı.')
    if NEEDS_KEY[provider] and (not key or len(key) > 500 or any(c.isspace() for c in key)):
        raise ValueError(f'{LABELS[provider]} için geçerli bir API anahtarı girin.')
    if not re.fullmatch(r'[A-Za-z0-9._:/-]{1,120}', model or ''):
        raise ValueError('Yalnızca model adını girin; URL kullanmayın.')
    if provider == 'gemini' and (key.startswith(('gsk_', 'sk-')) or not model.startswith('gemini-')):
        raise ValueError('Gemini için Google AI Studio anahtarı ve gemini- ile başlayan model adı kullanın.')
    if provider == 'groq' and key.startswith('AIza'):
        raise ValueError('Bu bir Google anahtarı; Groq anahtarları gsk_ ile başlar.')


# AI bağlantısı sayfasından gelen ayarı kaydeder.
def set_config(provider, key=None, model=None, enabled=None, clear_key=False):
    with lock:
        c = dict(_cfg[provider]) if provider in _cfg else None
        if c is None:
            raise ValueError('Geçersiz sağlayıcı.')
        if clear_key:
            c['key'] = ''
        elif key:
            c['key'] = key.strip()
        if model is not None:
            c['model'] = model.strip() or DEFAULTS[provider]
        if enabled is not None:
            c['enabled'] = bool(enabled)
        if c['enabled']:
            validate_config(provider, c['key'], c['model'])
        c['tested'] = False
        _cfg[provider] = c
        _save()


# Sağlayıcı kullanılabilir mi (anahtarı var mı / Ollama çalışıyor mu)?
def ready(p):
    c = _cfg[p]
    return c['enabled'] and (c['key'] or not NEEDS_KEY[p]) and bool(c['model'])


# Kullanılabilir sağlayıcıların sırası: Gemini → Groq → Ollama.
def chain():
    with lock:
        return [p for p in ORDER if ready(p)]


# Zincirin kısa kimliği (ekranda gösterilir).
def chain_id():
    return '>'.join(chain())


# Her sağlayıcının durumu (ayarlı, test edildi).
def status():
    with lock:
        return {p: {'label': LABELS[p], 'model': _cfg[p]['model'], 'enabled': _cfg[p]['enabled'], 'has_key': bool(_cfg[p]['key']),
                    'needs_key': NEEDS_KEY[p], 'ready': ready(p), 'tested': _cfg[p]['tested'], 'default': DEFAULTS[p],
                    'link': KEY_LINKS[p]} for p in ORDER}


# Zincirin okunabilir adı.
def chain_label(cid=None):
    parts = (cid if cid is not None else chain_id()).split('>')
    return ' → '.join(LABELS[p] for p in parts if p in LABELS) or 'Yapay zekâ'


# ---------- HTTP ----------
def _post(provider, url, payload, headers):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={'Content-Type': 'application/json', 'User-Agent': USER_AGENT, **headers})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT[provider]) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        raise _http_error(exc, provider) from None
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, ssl.SSLCertVerificationError):
            raise ProviderError('TLS sertifikası doğrulanamadı. Sistem saatini ve proxy sertifikalarını kontrol edin.') from None
        if provider == 'ollama':
            raise ProviderError('Ollama çalışmıyor. Ollama uygulamasını açın (ollama.com/download).') from None
        raise ProviderError(f'{LABELS[provider]} sunucusuna ulaşılamadı. İnternet bağlantısını kontrol edin.') from None
    except TimeoutError:
        raise ProviderError(f'{LABELS[provider]} {TIMEOUT[provider]} saniye içinde yanıt vermedi.') from None
    except (ValueError, TypeError):
        raise ProviderError(f'{LABELS[provider]} geçerli JSON yanıtı döndürmedi.') from None


# HTTP hatasını anlaşılır mesaja çevirir; kota/limit hatasında sıradakine geçilir.
def _http_error(exc, provider):
    try:
        body = json.loads(exc.read(65536))
        error = body.get('error', {}) if isinstance(body.get('error'), dict) else {'message': str(body.get('error', ''))}
        message = str(error.get('message', '')).lower()
        reasons = [str(d.get('reason', '')) for d in error.get('details', []) if isinstance(d, dict)]
    except Exception:
        message, reasons = '', []
    label = LABELS[provider]
    if exc.code == 429:
        return ProviderError(f'{label}: kota veya hız sınırı doldu (429).')
    if exc.code == 413:
        return ProviderError(f'{label}: belge bu sağlayıcının sınırı için çok uzun (413).')
    if exc.code == 401 or 'API_KEY_INVALID' in reasons or 'api key not valid' in message or 'invalid api key' in message:
        return ProviderError(f'{label}: API anahtarı kabul edilmedi.')
    if exc.code == 403:
        return ProviderError(f'{label}: erişim reddedildi (403). Anahtar kısıtlarını ve model iznini kontrol edin.')
    if exc.code == 404:
        hint = ' Komut satırında: ollama pull ' + _cfg['ollama']['model'] if provider == 'ollama' else ''
        return ProviderError(f'{label}: model bulunamadı (404). Model adını kontrol edin.{hint}')
    if exc.code == 400:
        return ProviderError(f'{label}: istek kabul edilmedi (400). Model JSON çıktıyı veya belge uzunluğunu desteklemiyor olabilir.')
    if exc.code >= 500:
        return ProviderError(f'{label}: servis geçici olarak kullanılamıyor ({exc.code}).')
    return ProviderError(f'{label}: istek tamamlanamadı (HTTP {exc.code}).')


# Yapay zekâ cevabındaki JSON'u ayıklar.
def _parse(text, provider):
    text = (text or '').strip()
    if text.startswith('```'):
        text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text)
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        raise ProviderError(f'{LABELS[provider]}: modelin JSON yanıtı okunamadı.') from None


def generate(provider, key, model, instructions, source, schema, attachment=None):
    """attachment: {'mime','name','data'(base64)} - taranmış PDF veya görsel; yalnızca Gemini destekler."""
    if attachment and provider != 'gemini':
        raise ProviderError(f'{LABELS[provider]} taranmış belge/görsel okuyamaz.')
    if provider == 'gemini':
        parts = [{'text': source}]
        if attachment:
            parts.insert(0, {'inlineData': {'mimeType': attachment['mime'], 'data': attachment['data']}})
        output = _post(provider, f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                       {'systemInstruction': {'parts': [{'text': instructions}]},
                        'contents': [{'role': 'user', 'parts': parts}],
                        'generationConfig': {'responseMimeType': 'application/json', 'responseJsonSchema': schema, 'maxOutputTokens': 8192}},
                       {'x-goog-api-key': key})
        candidates = output.get('candidates', [])
        if not candidates or candidates[0].get('finishReason') != 'STOP':
            raise ProviderError('Gemini yanıtı tamamlanmadı veya içerik filtresinde durdu.')
        return _parse(''.join(p.get('text', '') for p in candidates[0].get('content', {}).get('parts', []) if not p.get('thought')), provider)
    system = (instructions + '\n\nYanıtı YALNIZCA aşağıdaki JSON şemasına uyan tek bir JSON nesnesi olarak ver; açıklama veya kod bloğu ekleme.\n'
              'JSON şeması: ' + json.dumps(schema, ensure_ascii=False))
    messages = [{'role': 'system', 'content': system}, {'role': 'user', 'content': source}]
    if provider == 'groq':
        output = _post(provider, 'https://api.groq.com/openai/v1/chat/completions',
                       {'model': model, 'messages': messages, 'temperature': 0.2, 'max_completion_tokens': 8192,
                        'response_format': {'type': 'json_object'}},
                       {'Authorization': f'Bearer {key}'})
        choice = (output.get('choices') or [{}])[0]
        if choice.get('finish_reason') not in ('stop', None):
            raise ProviderError('Groq yanıtı yarıda kesildi (belge çok uzun olabilir).')
        return _parse(choice.get('message', {}).get('content', ''), provider)
    output = _post(provider, f'{OLLAMA_URL}/api/chat',
                   {'model': model, 'messages': messages, 'format': schema, 'stream': False,
                    'options': {'temperature': 0.2, 'num_ctx': 32768}}, {})
    return _parse(output.get('message', {}).get('content', ''), provider)


def run(instructions, source, schema, attachment=None):
    """Sıradaki sağlayıcılarla dener. (sonuç, sağlayıcı, model, notlar) döndürür."""
    with lock:
        order = [(p, _cfg[p]['key'], _cfg[p]['model']) for p in ORDER if ready(p)]
    if not order:
        raise ValueError('Yapay zekâ bağlantısı kurulmamış. AI bağlantısı sayfasından Gemini, Groq veya Ollama ayarlayın.')
    notes = []
    for provider, key, model in order:
        try:
            return generate(provider, key, model, instructions, source, schema, attachment), provider, model, notes
        except ProviderError as exc:
            notes.append(str(exc))
            if not exc.retry:
                break
    if attachment and 'gemini' not in [p for p, _, _ in order]:
        notes.append('Taranmış belge ve görseller için Google Gemini gerekli.')
    raise ValueError('Hiçbir yapay zekâ sağlayıcısı yanıt veremedi. ' + ' | '.join(notes))


# "Kaydet ve test et" düğmesi: sağlayıcıya kısa bir deneme isteği atar.
def test_connection(provider):
    with lock:
        c = dict(_cfg[provider])
    validate_config(provider, c['key'], c['model'])
    schema = {'type': 'object', 'properties': {'ok': {'type': 'boolean'}}, 'required': ['ok'], 'additionalProperties': False}
    result = generate(provider, c['key'], c['model'], 'Bağlantı testi. JSON içinde ok alanını true yap.', 'Agent bağlantı testi; kullanıcı belgesi içermez.', schema)
    if not isinstance(result, dict) or result.get('ok') is not True:
        raise ValueError('Servis yanıt verdi fakat beklenen test sonucu doğrulanamadı.')
    with lock:
        if _cfg[provider]['key'] == c['key'] and _cfg[provider]['model'] == c['model']:
            _cfg[provider]['tested'] = True
    return {'ok': True, 'message': f'{LABELS[provider]} bağlantısı ve {c["model"]} ile JSON üretimi doğrulandı.'}


# Bilgisayardaki Ollama modellerinin listesi.
def ollama_models():
    try:
        with urllib.request.urlopen(urllib.request.Request(f'{OLLAMA_URL}/api/tags', headers={'User-Agent': USER_AGENT}), timeout=3) as r:
            return sorted(m.get('name', '') for m in json.load(r).get('models', []) if m.get('name'))
    except Exception:
        return None


load_settings()
