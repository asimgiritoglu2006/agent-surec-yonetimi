"""Portal işlemleri: firma, hakem, muhasebe ve onay yetkilisinin yaptığı işler.

Bu dosya yalnızca başvuru kaydını (records.data JSON) değiştirir. Sunucu (server.py)
yetkiyi kontrol eder, kaydı yükler, buradaki apply() fonksiyonunu çağırır ve
sürüm numarasını artırarak geri yazar. Böylece yönetim panelindeki aşama şartları
(hakem raporu, onay, aylık teslim vb.) portalda yapılan işi otomatik olarak görür.

Rol → işlemler (Zafer Teknopark talepleri):
  firm       : reply (yanıt), answer (hakem sorusuna cevap, TLP-06),
               resubmit (eksik belgeyi yeniden teslim, TLP-03),
               monthly (aylık görev teslimi / "hareketim yok" beyanı, TLP-14, 15, 17, 18)
  reviewer   : accept / decline (hakemliği kabul-ret, TLP-07), question (firmaya soru, TLP-06),
               extension (süre uzatma talebi, TLP-07), report (karar + puan + imzalı rapor, TLP-08, 21)
  accounting : monthly_docs (muhtasar, SGK, tahakkuk evrakı yükleme, TLP-19)
  approver   : approve (komisyon kararı / destekli proje istisnası için yetkili onayı, TLP-10, 24)
"""
import secrets
from datetime import date, datetime, timedelta, timezone

# Aylık dönem maddeleri: hangi rol hangisini işaretleyebilir (TLP-19: muhasebe evrakı ayrı yetkili)
FIRM_ITEMS = ("report", "staff", "hours")
ACCOUNTING_ITEMS = ("muhtasar", "sgk", "tahakkuk")
ALL_ITEMS = FIRM_ITEMS + ACCOUNTING_ITEMS
ITEM_LABELS = {"report": "Aylık faaliyet raporu", "staff": "Personel ve proje formları", "hours": "Bölge dışı süre formları",
               "muhtasar": "Muhtasar beyanname", "sgk": "SGK hizmet listesi", "tahakkuk": "Tahakkuk fişi"}
OPINIONS = ("Olumlu", "Olumsuz", "Revizyon gerekli")
APPROVAL_TARGETS = {"decision": "Komisyon kararı", "exception": "Destekli proje istisnası"}


# Şu anki zaman (UTC, ISO biçimi).
def now_iso():
    return datetime.now(timezone.utc).isoformat()


# Bugünün tarihi (YYYY-AA-GG).
def today():
    return date.today().isoformat()


def add_business_days(start_iso, days, holidays=()):
    """Hafta sonlarını ve tanımlı resmî tatilleri atlayarak iş günü ekler.
    (Panel, varsayılan tatil takvimiyle tarihi ayrıca yeniden hesaplar.)"""
    d = date.fromisoformat(start_iso)
    skip = {h.get("date") for h in holidays if isinstance(h, dict)}
    while days > 0:
        d += timedelta(days=1)
        if d.weekday() < 5 and d.isoformat() not in skip:
            days -= 1
    return d.isoformat()


def text(body, key, limit, required=True):
    """Formdan gelen metni temizler; zorunluysa boş bırakılamaz."""
    value = str(body.get(key) or "").strip()[:limit]
    if required and not value:
        raise ValueError("Gerekli alanları doldurun.")
    return value


def log(record, message, user):
    """Başvurunun geçmişine (panelde 'Geçmiş' bölümü) kayıt düşer."""
    record.setdefault("log", []).insert(0, {"t": now_iso(), "text": f"{message} · {user} (portal)"})


def my_reviewer(record, user):
    """Hakem hesabını, başvurudaki hakem kaydıyla eşleştirir (panelde 'Portal hesabı' seçilerek bağlanır)."""
    for x in record.get("reviewers", []):
        if x.get("user") == user:
            return x
    raise ValueError("Hesabınız bu başvurudaki bir hakem kaydına bağlanmamış. Kontrol personelinden "
                     "hakem satırında 'Portal hesabı' olarak sizi seçmesini isteyin.")


def month_entry(record, period, create=True):
    """Seçilen dönemin (YYYY-AA) aylık kontrol kaydı; yoksa boş olarak açar."""
    if not (len(period) == 7 and period[4] == "-" and period[:4].isdigit() and period[5:].isdigit()
            and 1 <= int(period[5:]) <= 12):
        raise ValueError("Dönem seçin.")
    monthly = record.setdefault("monthly", {})
    if period not in monthly:
        if not create:
            raise ValueError("Bu dönem açılmamış.")
        monthly[period] = {"noActivity": False, "locked": "", **{k: False for k in ALL_ITEMS}}
    m = monthly[period]
    if m.get("locked"):
        raise ValueError("Bu dönem kilitlenmiş; değişiklik için yönetici şirketle iletişime geçin.")
    return m


# ---------------------------------------------------------------------------
# Rol işlemleri. Her fonksiyon: (kayıt, kullanıcı, form, belge_kaydet, kurallar) → kullanıcıya gösterilecek mesaj
# belge_kaydet(ad, base64, tür) dosyayı virüs taramasından geçirip belgeler tablosuna yazar → (belge_id, imza_bilgisi)
# ---------------------------------------------------------------------------

def firm_answer(record, user, body, store, rules):
    """TLP-06: Hakemin sorusuna firma cevabı."""
    qid = text(body, "qid", 40)
    q = next((x for x in record.get("qa", []) if x.get("id") == qid), None)
    if not q:
        raise ValueError("Soru bulunamadı.")
    q.update(answer=text(body, "answer", 2000), answeredBy=user, answeredAt=now_iso())
    log(record, "Hakem sorusu cevaplandı", user)
    return "Cevabınız kaydedildi."


def firm_resubmit(record, user, body, store, rules):
    """TLP-03: Bildirilen eksiklik için düzeltilmiş belgeyi yükler; madde 'yeniden teslim edildi' olur.
    Maddeyi kapatma (çözüldü) kararı kontrol personelindedir."""
    rid = text(body, "rid", 40)
    item = next((x for x in record.get("revisions", []) if x.get("id") == rid and x.get("notified")), None)
    if not item or item.get("resolved"):
        raise ValueError("Açık bir eksiklik maddesi seçin.")
    category = body.get("category") if body.get("category") in ("project", "cv", "company", "monthly") else "company"
    doc_id, _ = store(text(body, "name", 180), body.get("data", ""), category)
    item.update(resubmitted=now_iso(), resubmitDoc=doc_id, resubmitBy=user)
    log(record, f"Eksiklik için belge yeniden teslim edildi: {item.get('text', '')}", user)
    return "Belge yüklendi ve kontrol personeline iletildi."


def firm_monthly(record, user, body, store, rules):
    """TLP-14, 15, 17, 18: Firma kendi aylık maddelerini teslim eder veya 'hareketim yok' beyanı verir.
    İsteğe bağlı olarak faaliyet raporu dosyası yüklenir. Muhasebe evrakına dokunamaz."""
    m = month_entry(record, text(body, "period", 7))
    if body.get("noActivity"):
        m["noActivity"] = True
        m["noActivityBy"] = user
        log(record, f"{body['period']} dönemi için 'hareketim yok' beyanı verildi", user)
        return "Hareketsizlik beyanınız kaydedildi."
    chosen = [k for k in FIRM_ITEMS if body.get(k)]
    if not chosen:
        raise ValueError("Teslim ettiğiniz en az bir maddeyi seçin.")
    if body.get("data"):
        doc_id, _ = store(text(body, "name", 180), body["data"], "monthly")
        m.setdefault("files", []).append({"doc": doc_id, "by": user, "at": now_iso()})
    for k in chosen:
        m[k] = True
    m.setdefault("deliveredBy", {}).update({k: user for k in chosen})
    log(record, f"{body['period']} dönemi teslim edildi: " + ", ".join(ITEM_LABELS[k] for k in chosen), user)
    return "Teslimleriniz kaydedildi."


def reviewer_accept(record, user, body, store, rules):
    """TLP-07: Hakem görevi kabul eder; değerlendirme süresi (varsayılan 10 iş günü) başlar."""
    x = my_reviewer(record, user)
    if x.get("state") not in ("Atandı", "Kabul etti"):
        raise ValueError("Bu hakemlik için kabul aşaması geçti.")
    x.update(state="Kabul etti", evalStart=today(), dueFromPortal=True,
             evalDue=add_business_days(today(), int(rules.get("evaluate", 10)), rules.get("holidays") or ()))
    log(record, f"{x.get('name')} hakemliği kabul etti", user)
    return f"Hakemliği kabul ettiniz. Değerlendirme son tarihi: {x['evalDue']}."


def reviewer_decline(record, user, body, store, rules):
    """TLP-07: Hakem görevi reddeder; panel yeni hakem önerir."""
    x = my_reviewer(record, user)
    x.update(state="Reddetti", declineReason=text(body, "note", 1000))
    log(record, f"{x.get('name')} hakemliği reddetti", user)
    return "Hakemliği reddettiniz; yönetici şirket bilgilendirildi."


def reviewer_question(record, user, body, store, rules):
    """TLP-06: Hakem firmaya soru sorar; soru ve cevap başvuruda saklanır."""
    my_reviewer(record, user)
    record.setdefault("qa", []).append({"id": secrets.token_hex(6), "from": user, "question": text(body, "note", 2000),
                                        "at": now_iso(), "answer": ""})
    log(record, "Hakem firmaya soru sordu", user)
    return "Sorunuz firmaya iletildi."


def reviewer_extension(record, user, body, store, rules):
    """TLP-07: Değerlendirme süresi için uzatma talebi (kontrol personeli onaylar)."""
    x = my_reviewer(record, user)
    days = int(body.get("days") or 0)
    if not 1 <= days <= 30:
        raise ValueError("Uzatma 1-30 gün arasında olmalı.")
    x["extRequest"] = {"days": days, "reason": text(body, "note", 1000), "at": now_iso()}
    log(record, f"{x.get('name')} {days} gün süre uzatma istedi", user)
    return "Uzatma talebiniz kontrol personeline iletildi."


def reviewer_report(record, user, body, store, rules):
    """TLP-08, 21: Hakem kararı, puanı ve rapor dosyası. Rapor PDF/Word ise elektronik imza aranır;
    imza bulunursa rapor 'imzalı' sayılır, yoksa panelde imza uyarısı çıkar."""
    x = my_reviewer(record, user)
    if x.get("state") == "Reddetti":
        raise ValueError("Reddettiğiniz hakemlik için rapor gönderilemez.")
    opinion = body.get("opinion")
    if opinion not in OPINIONS:
        raise ValueError("Görüşünüzü seçin (Olumlu / Olumsuz / Revizyon gerekli).")
    try:
        score = int(body.get("score"))
    except (TypeError, ValueError):
        raise ValueError("0-100 arası bir puan girin.") from None
    if not 0 <= score <= 100:
        raise ValueError("0-100 arası bir puan girin.")
    if not body.get("data"):
        raise ValueError("Hakem raporu dosyasını ekleyin.")
    doc_id, sig = store(text(body, "name", 180), body["data"], "review")
    signed = bool(sig and sig.get("status") == "İmza bulundu")
    x.update(state="Rapor geldi", opinion=opinion, score=score, comment=text(body, "note", 3000),
             reportDoc=doc_id, reportAt=now_iso(), signed=signed or bool(x.get("signed")))
    log(record, f"{x.get('name')} raporu geldi: {opinion}, {score} puan" + ("" if signed else " (imza bulunamadı)"), user)
    return ("Raporunuz kaydedildi." + ("" if signed else
            " Dosyada elektronik imza bulunamadı; ıslak imzalıysa yönetici şirket elle onaylayacak."))


def accounting_docs(record, user, body, store, rules):
    """TLP-19: Muhasebe; muhtasar, SGK hizmet listesi ve tahakkuk fişini firma/dönem bazında yükler."""
    item = body.get("item")
    if item not in ACCOUNTING_ITEMS:
        raise ValueError("Evrak türünü seçin.")
    m = month_entry(record, text(body, "period", 7))
    doc_id, _ = store(text(body, "name", 180), body.get("data", ""), "accounting")
    m[item] = True
    m.setdefault("files", []).append({"doc": doc_id, "item": item, "by": user, "at": now_iso()})
    m.setdefault("deliveredBy", {})[item] = user
    log(record, f"{body['period']} dönemi {ITEM_LABELS[item]} yüklendi", user)
    return f"{ITEM_LABELS[item]} yüklendi ve teslim edildi olarak işaretlendi."


def approver_approve(record, user, body, store, rules):
    """TLP-10, 24: Yönetici şirket onay yetkilisinin gerekçeli onayı/reddi.
    'decision' onayı komisyon kararının yürürlüğe girmesi için şarttır (panelde aşama şartı)."""
    target = body.get("target")
    if target not in APPROVAL_TARGETS:
        raise ValueError("Onaylanacak konuyu seçin.")
    result = body.get("result")
    if result not in ("Onaylandı", "Reddedildi"):
        raise ValueError("Onay veya red seçin.")
    note = text(body, "note", 2000)
    approval = {"result": result, "by": user, "note": note, "at": now_iso()}
    record.setdefault("approvals", {})[target] = approval
    if target == "exception":
        exc = record.setdefault("exception", {"on": False, "doc": False, "approver": ""})
        exc["approver"] = f"{user} (portal onayı)" if result == "Onaylandı" else ""
    log(record, f"{APPROVAL_TARGETS[target]}: {result}", user)
    return f"{APPROVAL_TARGETS[target]} için kararınız kaydedildi: {result}."


# Rol → işlem adı → fonksiyon. Listede olmayan işlem reddedilir (yetki matrisi, TLP-22).
ACTIONS = {
    "firm": {"answer": firm_answer, "resubmit": firm_resubmit, "monthly": firm_monthly},
    "reviewer": {"accept": reviewer_accept, "decline": reviewer_decline, "question": reviewer_question,
                 "extension": reviewer_extension, "report": reviewer_report},
    "accounting": {"monthly_docs": accounting_docs},
    "approver": {"approve": approver_approve},
}


def apply(record, role, user, body, store, rules):
    """Rolün izin verilen işlemini kayda uygular ve kullanıcıya gösterilecek mesajı döndürür."""
    fn = ACTIONS.get(role, {}).get(body.get("action"))
    if not fn:
        raise ValueError("Bu işlem için yetkiniz yok.")
    return fn(record, user, body, store, rules)


def view(record, role, user):
    """Portal ekranı için role göre süzülmüş başvuru bilgisi (başka hakemlerin puanı vb. gösterilmez)."""
    out = {"qa": [], "revisions": [], "months": {}, "me": None, "approvals": {}, "decision": record.get("decision", "")}
    if role in ("firm", "reviewer"):
        out["qa"] = [{k: q.get(k, "") for k in ("id", "question", "answer", "at", "answeredAt")} for q in record.get("qa", [])]
    if role == "firm":
        out["revisions"] = [{k: v.get(k) for k in ("id", "text", "due", "resolved", "resubmitted")}
                            for v in record.get("revisions", []) if v.get("notified")]
    if role in ("firm", "accounting"):
        items = FIRM_ITEMS if role == "firm" else ACCOUNTING_ITEMS
        out["months"] = {p: {"locked": bool(m.get("locked")), "noActivity": bool(m.get("noActivity")),
                             **{k: bool(m.get(k)) for k in items}} for p, m in record.get("monthly", {}).items()}
        out["items"] = {k: ITEM_LABELS[k] for k in items}
    if role == "reviewer":
        x = next((r for r in record.get("reviewers", []) if r.get("user") == user), None)
        if x:
            out["me"] = {k: x.get(k) for k in ("name", "state", "acceptDue", "evalDue", "opinion", "score", "signed", "extRequest")}
    if role == "approver":
        out["approvals"] = record.get("approvals", {})
        out["decisionNote"] = record.get("decisionNote", "")
        out["exception"] = bool(record.get("exception", {}).get("on"))
        out["reviews"] = [{k: x.get(k) for k in ("name", "kind", "state", "opinion", "score", "signed")}
                          for x in record.get("reviewers", []) if x.get("state") != "Reddetti"]
    return out
