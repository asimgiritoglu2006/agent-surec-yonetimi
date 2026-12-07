# Agent — kurulum ve kabul kontrolü
Sunucu yalnızca yerel bilgisayarda dinler. MySQL seçiliyse WAMP çalışmalıdır. Proje klasöründe, sunucuda kullanacağınız Python ile:
1. python -m pip install -r requirements.txt
2. Hiç yönetici yoksa ilk açılışta admin / admin hesabı oluşur; ilk girişte parola değişimi istenir (en az 8 karakter). Diğer hesaplar uygulamada Kullanıcılar sayfasından (yalnızca sistem yöneticisi) veya python hesap_olustur.py ile açılır.
3. Baslat.ps1 veya Agent-Baslat.cmd ile başlatın; site kendiliğinden açılır (http://127.0.0.1:8768). Sunucu zaten çalışıyorsa başlatıcı bunu söyler.

## Roller ve bildirim
Kontrol personeli ve sistem yöneticisi mevcut ortak yönetim panelini kullanır. Firma, hakem, muhasebe ve onay hesaplarının başvuruları Kullanıcılar sayfasında atanır. Firma bildirimi için başvurunun eksiklik satırında bildirimi kaydedin. Firma kendi panelinden yanıt verir. Hakem görüş, muhasebe not, onay yetkilisi gerekçeli onay girebilir. Gelen kayıtlar Raporlar ve aktarım ekranındadır. Bunlar portal içi kayıtlardır; e-posta gönderilmez. Onay kaydı kendiliğinden aşama değiştirmez.

## Rapor ve CSV
Raporlar ve aktarım ekranında firma/proje metni ve aylık kaydın dönemi ile filtreleyin. Excel indir gerçek XLSX üretir; Yazdır / PDF kaydet tarayıcının yazdırma penceresini açar. CSV UTF-8 ve noktalı virgül kullanır. Örnek başlık: Firma;Proje;Tür. Tür: Ar-Ge veya Kuluçka. Önizleme yazmaz; onaydan sonra kayıt yapılır. Argeportal'dan otomatik eşzamanlama yapılmaz.

## Dönem kontrolü
Aylık kontrollerde başvurunun detayını açıp dönem oluşturun. Personel sayısı ve bölge dışı saatler için sistem referanslarını ve teslim değerlerini girin. Yeniden teslim geçmişi korunur. Son karşılaştırmada fark varsa dönemi kilitleyemezsiniz. Referanslar elle girilir; bordro veya Argeportal verisi otomatik alınmaz.

## Tam yedek
Sunucuyu durdurun. python agent_yedek.py al Yedek.json komutunu çalıştırın. Çıktı belgeleri, kullanıcı parola özetlerini ve yetkileri içerir; paylaşmayın. Dosya şifreli değildir. Yeni ve boş bir hedef veritabanı yapılandırıp python agent_yedek.py geri-yukle Yedek.json çalıştırın. Mevcut kayıtların üzerine yazılmaz. Üretimden önce MySQL yedeğinin ayrı ortamda geri yüklenmesini doğrulayın.

## Teslimden önce açık olanlar
TLP-01–13: Kurum onaylı belge matrisi, doğrulanmış imza, toplantı sağlayıcısı ve dış bildirim teslimi; dosya ile süreç kanıtlarının eşlenmesi.
TLP-14–21: Personel/proje bazlı saat ve muhasebe kaynağı entegrasyonu, aylık formların otomatik üretimi, bitirme hakemi değişikliğinin yetkili onayına bağlanması.
TLP-22–25: Personel ve sistem yöneticisi ayrımının inceltilmesi, belge bazlı muhasebe yetkisi, yürürlük tarihli onaylı kurallar ve Argeportal veri sözleşmesi.
TLP-26–28: MFA, TLS dağıtımı, zararlı dosya taraması, veri saklama politikası, gerçek yük testi, kurumla kararlaştırılmış performans/destek hedefleri ve lisans teslimi. Yerel test üretim kabulü değildir.

## Güncelleme: Raporlar ve aktarım → Başvuru işlemleri
Aylık form, seçilen başvurunun açılmış döneminden üretilir. Teslim işaretleri ile mevcut personel/süre karşılaştırma satırları Excel'e yazılır. Bu çıktı kurumun onaylı resmî form şablonu değildir.
Belge paylaşımı yalnızca seçilen belgenin çıkarılmış metnini ve yalnızca atanmış kullanıcıya açar. Yetki kaldırıldığında sonraki istekte erişim reddedilir.
Revizyon e-postası için açık revizyon maddesi gerekir. EML taslağı çevrimdışı alınabilir. Uygulamadan gönderim için başlatmadan önce AGENT_SMTP_HOST, AGENT_SMTP_FROM ve gerekirse AGENT_SMTP_PORT (varsayılan 587), AGENT_SMTP_USER, AGENT_SMTP_PASSWORD ortam değişkenlerini tanımlayın. Bağlantıda STARTTLS kullanılır. Alıcı ve gönderim ekrandan onaylanır.
Portal CSV çıktısı Agent'in Firma;Proje;Tür aktarım şemasıdır. Resmî Argeportal API yetkisi veya kurumun dosya şeması olmadan doğrudan portal senkronizasyonu etkin değildir.
test_mysql_gecici.py aynı bağlantıda geçici tablo kopyalarında çalışır; aylık form, metin erişim izni/iptali, CSV turu ve e-posta taslağını doğrular. Üretim kaydı eklemez.
