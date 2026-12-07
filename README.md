# Agent — Akıllı Süreç Yönetimi

Teknopark başvurularının önbaşvurudan proje bitirmeye kadar izlenmesi, belge kontrolü ve yapay zekâ destekli inceleme için yerel (tek bilgisayar) uygulama.

## Başlatma
1. WampServer'ı açın (simge yeşil olsun).
2. `Baslat.ps1` veya `Agent-Baslat.cmd` dosyasına çift tıklayın. Eksik Python paketleri kendiliğinden kurulur, site tarayıcıda açılır: http://127.0.0.1:8768
3. Sunucu penceresi açık kaldıkça site çalışır. Zaten çalışıyorsa başlatıcı bunu söyler; ikinci kopya açılmaz.

Gereksinim: Python 3.11+ (`python -m pip install -r requirements.txt`).

## Giriş ve kullanıcılar
- Hiç yönetici yoksa ilk açılışta `admin / admin` oluşur; ilk girişte parola değiştirilir. Parolalar en az 8 karakterdir.
- Roller: Sistem yöneticisi, Kontrol personeli (yönetim paneli) · Firma, Hakem, Muhasebe, Onay yetkilisi (yalnızca atandıkları başvuruları görür).
- Hesaplar uygulamada **Kullanıcılar** sayfasından (sistem yöneticisi) veya `python hesap_olustur.py` ile açılır.
- Aynı kullanıcı adına 5 dakikada 8 hatalı deneme o hesabı kısa süre kilitler. Oturum 8 saat sürer.

## Yapay zekâ
Sıra **Google Gemini → Groq → Ollama (yerel)**. Biri kota, hız sınırı, bağlantı veya sunucu hatası verirse sıradaki otomatik denenir; sonuçta kullanılan sağlayıcı kaydedilir.

| Sağlayıcı | Anahtar | Not |
|---|---|---|
| Google Gemini | aistudio.google.com/apikey | Taranmış PDF ve görselleri okuyabilen tek sağlayıcı |
| Groq | console.groq.com/keys (`gsk_…`) | Hızlı, ücretsiz katman; yalnızca metinli belgeler |
| Ollama | Gerekmez | Bilgisayarda çalışır, belge dışarı çıkmaz. Kurulum: ollama.com → `ollama pull qwen2.5:7b` |

- Ayarlar **AI bağlantısı** sayfasından yapılır ve `data/ai_ayar.json` dosyasına kaydedilir (anahtarlar içerir, paylaşmayın). Ortam değişkeni alternatifi: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OLLAMA_URL`.
- Kontrol maddeleri `rules.py` dosyasındadır. Yapay zekâ kabul/ret kararı vermez; "Bulundu" sonuçlarının alıntısı belgede doğrulanır, doğrulanamayan "Belirsiz"e çevrilir.

## Belgeler
PDF (en fazla 100 sayfa), DOCX, UTF-8 TXT, PNG/JPG/WEBP; en fazla 10 MB ve 150.000 karakter. Metni okunamayan (taranmış) PDF ve görseller dosyanın kendisiyle saklanır ve yalnızca Gemini'ye gönderilir. Belgeler başvuruya numarayla bağlanır; revizyon istenen belgeye yeni sürüm yüklenebilir.

## Çıktılar
- **Başvuru listeleri** (her sayfadaki tablo): *Excel indir* / *PDF indir* — ekranda süzülen kayıtlar, başlıklı ve renkli gerçek Excel tablosu (süzgeç, dondurulmuş başlık) veya yatay A4 PDF.
- **Raporlar ve aktarım**: Excel, PDF ve aylık form (iki sayfalı Excel tablosu).
- **Belge penceresi**: *Word raporu indir* — belge bilgisi, hızlı kontrol, yapay zekâ bulguları ve karar.

## Belge güvenliği
- **Virüs taraması**: yüklenen dosya önce diske yazılıp geri okunur; bilgisayardaki antivirüs (ör. Reason, Defender) engellerse yükleme reddedilir. Windows Defender açıksa ayrıca taranır. Sonuç belgenin kontrol listesinde görünür.
- **Elektronik imza**: PDF imza alanları (imzalayan, tarih) ve Word dijital imzaları tespit edilir. Kriptografik geçerlilik doğrulanmaz; ıslak imzalı taranmış belgeler görsel olarak kontrol edilmelidir.

## Kurallar ve tatiller
- İş günü hesabında hafta sonu ve **resmî tatiller** atlanır (Kural yönetimi → Resmî tatiller; eklenebilir/silinebilir). Dini bayramlar 2027'ye kadar Diyanet takvimine göre, sonrası tahminidir.
- Kural değişikliklerine **yürürlük tarihi** verilir; ileri tarihli değişiklik o gün kendiliğinden uygulanır, beklerken iptal edilebilir.

## Yedekleme
Sunucu her gün `data/yedekler` klasörüne tam yedek alır (son 14 saklanır); Kural yönetiminden *Şimdi yedek al* ile elle de alınabilir.

## Veritabanı
- `agent_ayar.json` varsa ve `"db": "mysql"` ise MySQL (WAMP) kullanılır; yoksa SQLite (`data/agent.db`). Örnek: `agent_ayar.ornek.json`.
- MySQL veritabanı `agent`; tablolar ilk açılışta oluşturulur (`utf8mb4_bin`). `max_allowed_packet` her açılışta 64 MB'a yükseltilir.
- Ortam değişkenleri: `AGENT_DB`, `AGENT_DB_HOST`, `AGENT_DB_PORT`, `AGENT_DB_USER`, `AGENT_DB_PASSWORD`, `AGENT_DB_NAME`, `AGENT_PORT`.

| Araç | Ne yapar |
|---|---|
| `python mysql_kontrol.py` | MySQL bağlantısını, tabloları ve paket sınırını denetler |
| `python tasi_mysql.py` | SQLite verisini MySQL'e kopyalar; var olan kayıtların üzerine yazmaz |
| `python agent_yedek.py al Yedek.json` / `geri-yukle Yedek.json` | Tam yedek / boş veritabanına geri yükleme (sunucu kapalıyken) |
| `python test_mysql_gecici.py` | Geçici tablolarda paylaşım, aylık form, CSV ve e-posta taslağını doğrular |

## Dosya yerleşimi
- Sunucu: `server.py` (HTTP + API), `ai_client.py` (sağlayıcılar), `agent_auth.py` (giriş/roller), `agent_islemler.py` (paylaşım, aylık form, CSV, e-posta), `rapor.py`, `rules.py`.
- Arayüz (`dist/`): `index.html` + `app.js`, `process.js`, `documents.js`, `agent.js`, `docview.js`, `demo.js`, `polish.js`, `rapor.js`, `shell.js` (menüler, Ctrl+K hızlı git); `giris.html` (giriş ve firma/hakem portalı), `kullanicilar.html`.

## Sınırlar
Yalnızca 127.0.0.1 üzerinde dinler; internete açmayın. Henüz yok (kurum yetkisi/kararı bekleyenler): çok faktörlü giriş, TLS, toplantı bağlantısı oluşturma, e-imza kriptografik doğrulaması, Argeportal entegrasyonu. E-posta yalnızca `AGENT_SMTP_*` tanımlıysa gönderilir. Ayrıntılı kabul kontrolü: `KONTROL-VE-KURULUM.md`.
