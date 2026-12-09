"""Yapay zekâ için kontrol maddeleri.

Bu liste sunumdaki taleplere (TLP-01, TLP-12 vb.) dayanan bir TASLAKTIR.
Teknopark'ın gerçek kurallarına göre buradan düzenleyin: server.py'ye dokunmadan
madde ekleyebilir, silebilir veya "kural" cümlesini değiştirebilirsiniz.

Her madde: (başlık, yapay zekâya verilen kural cümlesi).
Anahtarlar server.py içindeki CATEGORIES ile aynı olmalıdır.
"""

REQUIREMENTS = {
    "project": [
        ("Proje amacı", "Projenin amacı ve hedefleri açıkça yazılmış mı?"),
        ("Yenilik yönü", "Projenin yenilikçi veya özgün yönü anlatılmış mı?"),
        ("İş paketleri", "İş paketleri tanımlanmış mı? Her paketin adı, içeriği ve çıktısı var mı?"),
        ("Takvim", "Proje süresi ve iş paketlerinin takvimi verilmiş mi?"),
        ("Proje ekibi", "Projede çalışacak kilit personel ve rolleri belirtilmiş mi?"),
    ],
    "cv": [
        ("Eğitim", "Okul, bölüm ve mezuniyet bilgisi var mı?"),
        ("Deneyim", "İş deneyimi (kurum, görev, süre) yazılmış mı?"),
        ("Uzmanlık", "Uzmanlık alanı veya beceriler belirtilmiş mi?"),
        ("Projedeki rolle ilişkili deneyim", "Belgede projedeki göreviyle ilişkilendirilebilecek bir deneyim veya rol bilgisi var mı? (Uygunluk kararı verme, yalnızca bilginin var olup olmadığını söyle.)"),
    ],
    "company": [
        ("Firma unvanı", "Firmanın tam ticari unvanı yazılmış mı?"),
        ("Vergi bilgileri", "Vergi dairesi ve vergi numarası var mı?"),
        ("Adres", "Firma adresi yazılmış mı?"),
        ("MERSİS", "MERSİS numarası var mı?"),
        ("Sicil ve ortaklık", "Ticaret sicil bilgisi ve ortaklık yapısı yer alıyor mu?"),
    ],
    "monthly": [
        ("Rapor dönemi", "Raporun hangi aya veya döneme ait olduğu yazılmış mı?"),
        ("Proje faaliyetleri", "O dönemde yapılan faaliyetler veya iş paketi ilerlemesi anlatılmış mı?"),
        ("Personel bilgileri", "Çalışan personel bilgisi veya sayısı verilmiş mi?"),
        ("Süre bilgileri", "Çalışma süresi (saat/gün) bilgisi var mı?"),
    ],
    # Hakem portalından yüklenen değerlendirme raporu (TLP-08, TLP-21)
    "review": [
        ("Değerlendirilen proje", "Raporda değerlendirilen projenin adı veya firması yazılmış mı?"),
        ("Hakem görüşü", "Hakemin olumlu/olumsuz görüşü ve gerekçesi yazılmış mı?"),
        ("İmza ve tarih", "Raporda hakemin adı, imzası veya tarih bilgisi var mı?"),
    ],
    # Muhasebe portalından yüklenen evrak (TLP-19)
    "accounting": [
        ("Dönem", "Evrakın ait olduğu ay/dönem yazılmış mı?"),
        ("Firma", "Firma unvanı veya vergi numarası var mı?"),
        ("Tutar veya liste", "Beyan tutarı, prim tutarı veya personel listesi yer alıyor mu?"),
    ],
}


# Belge türlerinin ekrandaki adı.
CATEGORY_LABELS = {
    "project": "Proje başvurusu",
    "cv": "Personel özgeçmişi",
    "company": "Firma bilgileri",
    "monthly": "Aylık faaliyet raporu",
    "review": "Hakem raporu",
    "accounting": "Muhasebe evrakı",
}

# Başvuru aşamasında bir firmadan beklenen belge türleri (agent, eksik olanları kod ile tespit eder).
EXPECTED_DOCUMENTS = ["project", "cv", "company"]
# Operasyonel taslak: yalnızca yükleme ekranında desteklenen belge türleri.
STAGE_DOCUMENTS = {0:["project"], 1:EXPECTED_DOCUMENTS, 2:EXPECTED_DOCUMENTS,
                   3:EXPECTED_DOCUMENTS, 4:EXPECTED_DOCUMENTS, 5:EXPECTED_DOCUMENTS,
                   6:[*EXPECTED_DOCUMENTS,"monthly"], 7:[*EXPECTED_DOCUMENTS,"monthly"]}
