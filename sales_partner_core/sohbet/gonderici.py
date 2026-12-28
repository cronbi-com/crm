"""Destek talebinin olaylarını sohbet sitesine bildirir. Sözleşme sohbet deposundaki `docs/KOPRU.md` belgesindedir.

1. Kanca olayı talebin yazıldığı işlemde “SP Sohbet Olayi” tablosuna yazar. Talep geri alınırsa olay da geri alınır.
2. İşlem kesinleşince arka plan işi bekleyen olayları sırayla gönderir. Giden olay tablodan silinir.
3. Gidemeyen olay bekler. Sonraki olay, sohbete giriş ya da ayar kaydı bekleyenleri yeniden gönderir.
4. Yeniden denemenin değiştirmeyeceği hatada olay durur. Yönetici nedeni okur ve olayı yeniden bekletir.

Zamanlanmış iş yoktur. Sohbet ayarı boşsa hiçbir şey yazılmaz.
Kanca hata vermez: bildirim yazılamadı diye talep, yanıt ya da gelen e-posta kaybolmaz.
"""

from __future__ import annotations

import json
import time
import uuid

import frappe
import requests
from frappe.utils import add_days, get_system_timezone, now_datetime, time_diff_in_seconds
from redis.exceptions import LockError
from zoneinfo import ZoneInfo

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.crm import destek, proje_izni
from sales_partner_core.crm.sabitler import HELPDESK_DURUMLARI, TALEP_DURUM_ADLARI
from sales_partner_core.crm.adres import on_yuz_adresi
from sales_partner_core.sohbet import ayarlar, imza, olay

TABLO = "SP Sohbet Olayi"
TALEP = "HD Ticket"
BEKLIYOR = "Bekliyor"
DURDU = "Durdu"
OLAY_YOLU = "/api/method/cronbi_chat.bridge.receiver.receive"
SURE = 10
OBEK = 100
# İş bu süre dolunca kalanı yeni işe bırakır. Kuyruk işi `IS_SURESI` dolunca keserdi.
IS_SURESI = 300
GONDERME_SURESI = 240
KILIT = "sp-sohbet-gonderici"
GERI_ALMA_NOKTASI = "sp_sohbet_olayi"
# Duran bildirim müşterinin metnini taşır. Bu kadar gün sonra silinir.
DURAN_GUNU = 30
# Talebi açan ilk mesaj ve mesajın kendiliğinden değiştirdiği durum bu süre içinde yazılır.
AYNI_IS_SURESI = 60
# Bu yanıtlar yalnız o talebin sırasını etkiler. Öteki geçici hatalarda sitenin tamamı beklenir.
TALEBE_OZGU = (409, 500)
KALICI_NEDENLER = {
    "no-route": "Sohbet sitesinde bu projenin kanalı tanımlı değil. Kanalı kaynak kaydına ekleyin.",
    "bad-link": "Talebin bağlantısı sohbetteki kaynak adresiyle başlamıyor. Kaynak adresini düzeltin.",
    "invalid": "Sohbet sitesi bildirimin içeriğini kabul etmedi.",
    "too-large": "Bildirim çok büyük.",
}


# --- Kancalar ----------------------------------------------------------------------------


def talep_eklendi(doc, method=None) -> None:
    _guvenle(doc, lambda: _yaz("ticket.created", doc, yapan=_oturumdaki()))


def talep_silindi(doc, method=None) -> None:
    """Talep silinince bekleyen bildirimleri de silinir. Müşterinin metni kutuda kalmaz."""
    frappe.db.delete(TABLO, {"talep": str(doc.name)})


def talep_degisti(doc, method=None) -> None:
    onceki = doc.get_doc_before_save()
    if onceki and onceki.status != doc.status and not _mesajin_sonucu(doc):
        _guvenle(doc, lambda: _yaz("ticket.status_changed", doc, yapan=_oturumdaki()))


def mesaj_eklendi(doc, method=None) -> None:
    if doc.get("reference_doctype") != TALEP or doc.get("communication_type") != "Communication":
        return
    _guvenle(doc, lambda: _mesaji_yaz(doc))


def atama_eklendi(doc, method=None) -> None:
    if doc.get("reference_type") != TALEP or doc.get("status") != "Open" or not doc.get("allocated_to"):
        return
    _guvenle(
        doc,
        lambda: _yaz(
            "ticket.assigned",
            _talep(doc.reference_name),
            yapan=_oturumdaki(),
            sorumlu=_ad(doc.allocated_to),
            # Frappe talebin atanan listesini bu kancadan sonra günceller.
            atanan=doc.allocated_to,
        ),
    )


def _guvenle(doc, is_) -> None:
    """Olayı yazar. Hata olursa yalnız olayı geri alır. Talebin kendisi yazılmış kalır.

    Veritabanı kilitlenmesi bunun dışındadır. Kilitlenmede veritabanı talebi de geri alır.
    Hata yutulsaydı kullanıcı kaybolan talebi kaydedilmiş sanırdı.
    """
    if frappe.flags.in_migrate or frappe.flags.in_install:
        return
    noktali = False
    try:
        if not ayarlar.oku():
            return
        frappe.db.savepoint(GERI_ALMA_NOKTASI)
        noktali = True
        is_()
    except frappe.QueryDeadlockError:
        raise
    except Exception:  # noqa: BLE001 - kanca her talep kaydında çalışır, bildirim hatası isteğe çıkmamalıdır
        _hatayi_yaz(doc)
        if noktali:
            # Nokta silinmişse talep de geri alınmıştır. O hata yükselir.
            frappe.db.rollback(save_point=GERI_ALMA_NOKTASI)


def _hatayi_yaz(doc) -> None:
    # Kayda talebin içeriği yazılmaz. Yalnız kaydın adı ve hatanın izi yazılır.
    frappe.logger("sp_sohbet").exception(f"Sohbet olayı yazılamadı: {doc.doctype} {doc.name}")


def _mesaji_yaz(doc) -> None:
    talep = _talep(doc.reference_name)
    metin = _duz(doc.get("text_content") or doc.get("content"))
    if doc.sent_or_received == "Sent":
        _yaz("ticket.agent_reply", talep, yapan=_ad(doc.get("user")) or doc.get("sender_full_name"), metin=metin)
    elif not _acan_mesaj(talep, metin):
        yazan = doc.get("sender_full_name") or doc.get("sender")
        _yaz("ticket.customer_message", talep, yapan=yazan, metin=metin)


def _acan_mesaj(talep, metin: str) -> bool:
    """Mesaj talebi açan mesaj mı? Helpdesk açıklamayı talep ile aynı anda bir de mesaj olarak yazar."""
    yeni = time_diff_in_seconds(now_datetime(), talep.creation) < AYNI_IS_SURESI
    aciklama = _duz(talep.get("description"))
    return yeni and (not aciklama or aciklama == metin)


def _mesajin_sonucu(doc) -> bool:
    """Durumu yeni yazılan mesaj mı değiştirdi? O mesajın bildirimi zaten gider, ikinci bildirim gürültü olur."""
    if doc.flags.get("customer_reply_reopen"):
        return True
    alan = {
        HELPDESK_DURUMLARI["yanitlandi"]: "last_agent_response",
        HELPDESK_DURUMLARI["acik"]: "last_customer_response",
    }.get(doc.status)
    zaman = doc.get(alan) if alan else None
    return bool(zaman) and time_diff_in_seconds(now_datetime(), zaman) < AYNI_IS_SURESI


# --- Olayın içeriği ----------------------------------------------------------------------


def _talep(ad):
    return frappe.get_doc(TALEP, ad)


def _duz(icerik) -> str:
    return destek.html_duz_metin(icerik)


def _ad(kullanici: str | None) -> str | None:
    return (frappe.db.get_value("User", kullanici, "full_name") or kullanici) if kullanici else None


def _oturumdaki() -> str | None:
    """İşi yapan kişinin adı. Sistem kimliğiyle yazılan işte ad yoktur."""
    return None if frappe.session.user in ("Administrator", "Guest") else _ad(frappe.session.user)


def _projesi(talep, atanan: str | None = None) -> str | None:
    """Talebin projesi. Proje kesin değilse `None` döner ve bildirim gitmez.

    Panel, izi olmayan talebi varsayılan projede gösterir. Bildirimde bu yapılmaz:
    öteki projenin müşterisinin adı ve mesajı varsayılan projenin kanalına düşerdi.
    """
    if talep.get("sp_proje"):
        return talep.sp_proje
    if not proje_izni.cok_projeli_mi():
        return proje_izni.varsayilan()
    izler = (_bagli_kayit_projeleri(talep), _sorumlu_projeleri(talep, atanan), _adres_projeleri(talep))
    # İlk iz karar verir. İz iki projeyi gösteriyorsa proje kesin değildir.
    projeler = next((p for p in izler if p), set())
    return projeler.pop() if len(projeler) == 1 else None


def _bagli_kayit_projeleri(talep) -> set[str]:
    baglar = [(h, talep.get(a)) for a, h in proje_izni.mevcut()["talep_baglari"].items() if talep.get(a)]
    return _kayitlarin_projeleri(baglar)


def _kayitlarin_projeleri(kayitlar: list[tuple[str, str]]) -> set[str]:
    if not kayitlar:
        return set()
    # Sistem işi: yalnız proje kodları okunur.
    projeler = frappe.get_all("SP Proje", pluck="name", limit=100)
    return {p for p in projeler if any(proje_izni._saklanan_projede(t, ad, p, None) for t, ad in kayitlar)}


def _sorumlu_projeleri(talep, atanan: str | None) -> set[str]:
    kisiler = [atanan] if atanan else json.loads(talep.get("_assign") or "[]")
    return {p for p in (proje_izni.profil_projesi(k) for k in kisiler) if p}


def _adres_projeleri(talep) -> set[str]:
    adres = destek.eposta_anahtari(talep.get("raised_by") or "")
    if not adres:
        return set()
    # Sistem işi: adresin kayıtlı olduğu kayıtların yalnız adları okunur.
    alanlar = {"CRM Lead": {"email": adres}, "Contact": {"email_id": adres, "user": ("is", "not set")}}
    return _kayitlarin_projeleri(
        [(tablo, ad) for tablo, suzgec in alanlar.items() for ad in frappe.get_all(tablo, suzgec, pluck="name", limit=100)]
    )


def _musteri(talep) -> str | None:
    ad = frappe.db.get_value("Contact", talep.contact, "full_name") if talep.get("contact") else None
    return ad or talep.get("raised_by")


def _durum_adi(durum: str) -> str:
    kod = next((k for k, ad in HELPDESK_DURUMLARI.items() if ad == durum), None)
    return TALEP_DURUM_ADLARI.get(kod, durum)


def _yaz(tur: str, talep, yapan=None, sorumlu=None, metin=None, atanan=None) -> None:
    proje = _projesi(talep, atanan)
    if not proje:
        return
    kimlik = str(uuid.uuid4())
    kod = talep.get("sp_kod") or str(talep.name)
    zaman = now_datetime().replace(microsecond=0, tzinfo=ZoneInfo(get_system_timezone())).isoformat()
    govde = olay.olay_govdesi(
        tur,
        proje,
        # Bağlantı gönderirken yeniden kurulur. Adres ayarı düzelince bekleyen olay doğru adresle gider.
        {"kod": kod, "konu": talep.subject, "durum": _durum_adi(talep.status), "adres": _talep_adresi(proje, kod)},
        kimlik,
        zaman,
        musteri=_musteri(talep),
        yapan=yapan,
        sorumlu=sorumlu,
        metin=metin,
    )
    # İç tablo. Kancayı çalıştıran kullanıcının bu tabloda izni yoktur.
    frappe.get_doc(
        {
            "doctype": TABLO,
            "tur": tur,
            "proje": proje,
            "talep": str(talep.name),
            "talep_kodu": kod,
            "olay_kimligi": kimlik,
            "govde": json_kaydi(govde),
        }
    ).insert(ignore_permissions=True)
    kuyruga_al()


def _talep_adresi(proje: str, kod: str) -> str:
    return f"{on_yuz_adresi(proje)}/crm/destek/{kod}"


# --- Gönderim ----------------------------------------------------------------------------


def kuyruga_al() -> None:
    """Gönderimi arka plan işine bırakır. İş, bu istekteki yazılanlar kesinleşince başlar."""
    frappe.enqueue(
        "sales_partner_core.sohbet.gonderici.gonder", queue="short", timeout=IS_SURESI, enqueue_after_commit=True
    )


def bekleyen_varsa_gonder() -> None:
    if frappe.db.exists(TABLO, {"durum": BEKLIYOR}):
        kuyruga_al()


def gonder() -> None:
    """Arka plan işi: bekleyen olayları sırayla gönderir. Aynı anda tek gönderici çalışır."""
    ayar = ayarlar.oku()
    if not ayar:
        return
    bitis = time.monotonic() + GONDERME_SURESI
    atlanan: set[str] = set()
    _eskileri_sil()
    while True:
        kilit = frappe.cache.lock(frappe.cache.make_key(KILIT), timeout=IS_SURESI)
        if not kilit.acquire(blocking=False):
            return
        try:
            # Yeni işlem, kilit alınana kadar kesinleşen olayları görür.
            frappe.db.commit()
            suruyor = _bekleyenleri_gonder(ayar, atlanan, bitis)
        finally:
            try:
                kilit.release()
            except LockError:
                pass  # Kilidin süresi dolmuş. Sohbet sitesi aynı olayı ikinci kez yazmaz.
        # Kilit tutulurken gelen iş geri döndü. Yeni işlem onun olayını görür.
        frappe.db.commit()
        if not suruyor or not _sirada(atlanan, 1):
            return
        if time.monotonic() >= bitis:
            kuyruga_al()
            frappe.db.commit()
            return


def _eskileri_sil() -> None:
    frappe.db.delete(TABLO, {"durum": DURDU, "creation": ("<", add_days(now_datetime(), -DURAN_GUNU))})
    frappe.db.commit()


def _sirada(atlanan: set[str], sinir: int) -> list:
    suzgec = {"durum": BEKLIYOR}
    if atlanan:
        suzgec["talep"] = ("not in", sorted(atlanan))
    # Sistem işi: gönderim kutusu okunur. Kullanıcıya veri dönmez.
    return frappe.get_all(
        TABLO,
        filters=suzgec,
        fields=["name", "talep", "talep_kodu", "proje", "olay_kimligi", "govde", "deneme"],
        order_by="name asc",
        limit=sinir,
    )


def _bekleyenleri_gonder(ayar: dict, atlanan: set[str], bitis: float) -> bool:
    """Bekleyenler ya da süre bitene kadar gönderir. Sohbet sitesine ulaşılamıyorsa `False` döner."""
    while satirlar := _sirada(atlanan, OBEK):
        for s in satirlar:
            if s.talep in atlanan:
                continue
            if time.monotonic() >= bitis:
                return True
            durum, neden = _istek_at(ayar, s)
            karar = olay.yanit_karari(durum)
            if karar == olay.BITTI:
                # Satır doğrudan silinir. `delete_doc` müşterinin metnini “Deleted Document” tablosuna kopyalardı.
                frappe.db.delete(TABLO, {"name": s.name})
            else:
                degisen = {"deneme": s.deneme + 1, "son_hata": neden, "son_deneme": now_datetime()}
                if karar == olay.BIRAK:
                    degisen["durum"] = DURDU
                frappe.db.set_value(TABLO, s.name, degisen)
            # Her sonuç hemen kesinleşir. İş yarıda kesilirse giden olay yeniden gönderilmez.
            frappe.db.commit()
            if karar == olay.YENIDEN:
                if durum not in TALEBE_OZGU:
                    return False
                # Talebin sonraki olayları sırasını bekler. Öteki talepler sürer.
                atlanan.add(s.talep)
    return True


def _istek_at(ayar: dict, s) -> tuple[int | None, str]:
    """Olayı gönderir. Yanıtın durumunu ve yöneticiye yazılacak nedeni döner."""
    govde = json.loads(s.govde)
    govde["ticket"]["url"] = _talep_adresi(s.proje, s.talep_kodu)
    baytlar = olay.govde_baytlari(govde)
    basliklar = imza.istek_basliklari(ayar["sohbet_kaynagi"], ayar["imza_key"], s.olay_kimligi, baytlar)
    try:
        yanit = requests.post(
            ayar["istek_adresi"] + OLAY_YOLU, data=baytlar, headers=basliklar, timeout=SURE, allow_redirects=False
        )
    except requests.RequestException as hata:
        # Hatanın metni adres ya da başlık taşıyabilir. Yalnız türü yazılır.
        return None, f"Sohbet sitesine ulaşılamadı ({type(hata).__name__})."
    if yanit.status_code == 401:
        return 401, "Sohbet sitesi isteği tanımadı. Kaynak adını ve imza anahtarını denetleyin."
    try:
        kod = yanit.json()["message"]["code"]
    except (ValueError, KeyError, TypeError):
        kod = None
    return yanit.status_code, KALICI_NEDENLER.get(kod, f"Sohbet sitesi {yanit.status_code} yanıtı verdi.")
