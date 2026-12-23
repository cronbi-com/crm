"""Çekirdeğin depo arayüzünün Frappe karşılığı.

Kaynak sırası:
1. Frappe'nin kendi sağlayıcı kaydı (`Flow Provider`). Frappe 16.60.0 sürümünden beri vardır, Frappe 15'te yoktur.
   Frappe ekranında girilen anahtar sağlayıcının ilk anahtarı olur. Değeri kopyalanmaz, her istekte oradan okunur.
2. Kendi kayıtlarımız: `SP YZ Saglayici` ve `SP YZ Anahtar`. Ek anahtarlar, sıra ve kademe modelleri buradadır.

Yazma kuralı: durum, geçiş ve kullanım yazıları hemen kesinleşir (`frappe.db.commit`).
Neden: çağıranın işlemi sonradan geri alınsa da "bu anahtar bekliyor" bilgisi kaybolmamalı.
Bedeli: yapay zekâ çağrısı, bekleyen yazısı olmayan bir işlemde yapılmalıdır. Sıra şudur: oku, modeli çağır, sonra yaz.
Durum satırı `SELECT ... FOR UPDATE` ile kilitlenir. Kilit yalnız okuma ile yazma arasında tutulur, model çağrısı boyunca tutulmaz.

Bu dosyadaki okumalar sistem işidir. Sağlayıcı ayarını yalnız sistem yöneticisi görür.
Sıradan kullanıcının isteği modeli çağırırken anahtar sunucuda okunur ve hiçbir yanıta girmez.
"""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import replace
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from typing import Callable

import frappe
from frappe.utils import add_days, cint, convert_utc_to_system_timezone, flt, today
from frappe.utils.password import get_decrypted_password

from sales_partner_core.yapay_zeka.cekirdek import flow_esleme, guvenlik
from sales_partner_core.yapay_zeka.cekirdek.turler import (
    DURUM_HAZIR,
    DURUMLAR,
    KADEMELER,
    AnahtarBilgisi,
    AnahtarDurumu,
    CagriBaglami,
    GecisKaydi,
    GunlukSinir,
    KullanimKaydi,
    SaglayiciAyari,
)

AYAR = "SP YZ Ayarlari"
SAGLAYICI = "SP YZ Saglayici"
ANAHTAR = "SP YZ Anahtar"
GECIS = "SP YZ Gecis"
KULLANIM = "SP YZ Kullanim"
FLOW_SAGLAYICI = "Flow Provider"
FLOW_AYAR = "Flow Settings"
FLOW_MODEL = "Flow Model"
KAYNAK_KENDI = "kendi"
KAYNAK_FLOW = "frappe-flow"
KAYNAK_FLOW_MODEL = "frappe-flow-model"
SILME_ISARETI = "sp_yz_kullanim_silindi"

SAGLAYICI_ALANLARI = ["name", "api", "taban_adres", "etkin", "sira", "model_hizli", "model_dengeli", "model_guclu", "secenekler"]
DURUM_ALANLARI = ["durum", "durum_bitis", "ardisik_hata", "devre_bitis", "devre_sayaci", "sinir_sayaci", "son_kullanim", "son_hata_sinifi"]
ANAHTAR_ALANLARI = ["name", "saglayici", "etiket", "kaynak", "son_dort", "sira", "etkin", "izinli_modeller", "sir_surumu", "proje", *DURUM_ALANLARI]


# ---------------------------------------------------------------------------
# Çeviriler
# ---------------------------------------------------------------------------


def _an(deger) -> float | None:
    """Saniye damgası. Boş alan veritabanında 0 durur."""
    sayi = flt(deger)
    return sayi if sayi > 0 else None


def durum_oku(satir) -> AnahtarDurumu:
    return AnahtarDurumu(
        durum=satir.durum if satir.durum in DURUMLAR else DURUM_HAZIR,
        bitis=_an(satir.durum_bitis),
        ardisik_hata=cint(satir.ardisik_hata),
        devre_bitis=_an(satir.devre_bitis),
        devre_sayaci=cint(satir.devre_sayaci),
        sinir_sayaci=cint(satir.sinir_sayaci),
        son_kullanim=_an(satir.son_kullanim),
        son_hata_sinifi=satir.son_hata_sinifi or None,
    )


def durum_alanlari(d: AnahtarDurumu) -> dict:
    return {
        "durum": d.durum,
        "durum_bitis": d.bitis or 0,
        "ardisik_hata": d.ardisik_hata,
        "devre_bitis": d.devre_bitis or 0,
        "devre_sayaci": d.devre_sayaci,
        "sinir_sayaci": d.sinir_sayaci,
        "son_kullanim": d.son_kullanim or 0,
        "son_hata_sinifi": d.son_hata_sinifi,
    }


def izinli_modeller_oku(metin) -> tuple:
    return tuple(satir.strip() for satir in (metin or "").splitlines() if satir.strip())


def saglayici_cevir(satir) -> SaglayiciAyari:
    try:
        secenekler = json.loads(satir.secenekler) if satir.secenekler else {}
    except ValueError:
        secenekler = {}
    return SaglayiciAyari(
        kod=satir.name,
        api=satir.api,
        taban_adres=satir.taban_adres or "",
        etkin=bool(cint(satir.etkin)),
        sira=cint(satir.sira),
        modeller={k: satir.get(f"model_{k}") for k in KADEMELER if satir.get(f"model_{k}")},
        secenekler=secenekler if isinstance(secenekler, dict) else {},
    )


def anahtar_cevir(satir) -> AnahtarBilgisi:
    return AnahtarBilgisi(
        kimlik=satir.name,
        saglayici=satir.saglayici,
        etiket=satir.etiket,
        sira=cint(satir.sira),
        etkin=bool(cint(satir.etkin)),
        izinli_modeller=izinli_modeller_oku(satir.izinli_modeller),
        durum=durum_oku(satir),
        sir_surumu=cint(satir.sir_surumu),
        son_dort=satir.son_dort or "",
        proje=satir.get("proje") or None,
    )


def yerel_an(damga: float) -> datetime:
    """Saniye damgasını sitenin saatindeki `datetime` değerine çevirir."""
    return convert_utc_to_system_timezone(datetime.fromtimestamp(damga, tz=timezone.utc).replace(tzinfo=None))


def iso_yerel(an) -> str | None:
    """Sitenin saatindeki bir anı ISO 8601 biçiminde, saat farkıyla yazar. Örnek: `2026-11-18T13:55:02+03:00`.

    Bu uçlardaki bütün tarih ve saatler bu biçimdedir.
    """
    if not an:
        return None
    an = frappe.utils.get_datetime(an)
    if an.tzinfo is None:
        an = an.replace(tzinfo=ZoneInfo(frappe.utils.get_system_timezone()))
    return an.replace(microsecond=0).isoformat()


def _kayit_ani(damga: float | None):
    return yerel_an(damga).replace(tzinfo=None) if damga else None


def ayarlar() -> dict:
    """Site ayarları. Hiç kaydedilmemiş ayarda varsayılanlar döner: açık ve sınırsız."""
    # Sistem işi: ayar kaydını yalnız sistem yöneticisi okur. Buradan yalnız üç sayı çıkar.
    kayitli = frappe.db.get_singles_dict(AYAR)
    return {
        "etkin": bool(cint(kayitli.get("etkin", 1))),
        "gunluk_proje_siniri": max(0, cint(kayitli.get("gunluk_proje_siniri"))),
        "gunluk_kullanici_siniri": max(0, cint(kayitli.get("gunluk_kullanici_siniri"))),
        # Kapalıyken sağlayıcı ve model adını yalnız sistem yöneticisi görür.
        "saglayici_adini_goster": bool(cint(kayitli.get("saglayici_adini_goster", 0))),
        "kullanim_saklama_gunu": max(0, cint(kayitli.get("kullanim_saklama_gunu", 90))),
        "belge_belirtec_tavani": max(0, cint(kayitli.get("belge_belirtec_tavani", 2000000))),
    }


# ---------------------------------------------------------------------------
# Frappe'nin kendi sağlayıcı kaydı (Flow)
# ---------------------------------------------------------------------------


def flow_var_mi() -> bool:
    """Bu sitede Frappe'nin `Flow Provider` kaydı var mı? Frappe 15'te yoktur."""
    return bool(frappe.db.exists("DocType", FLOW_SAGLAYICI))


def flow_satirlari() -> list:
    if not flow_var_mi():
        return []
    alanlar = ["name", "provider", "enabled", "base_url"]
    # `api` alanı Frappe 16.68.0 sürümünde geldi.
    if frappe.get_meta(FLOW_SAGLAYICI).has_field("api"):
        alanlar.append("api")
    # Sistem işi: bu kaydı yalnız sistem yöneticisi okur. Anahtar alanı okunmaz.
    return [dict(s) for s in frappe.get_all(FLOW_SAGLAYICI, fields=alanlar, order_by="creation asc")]


def flow_modelleri() -> tuple:
    """`(küçük model, varsayılan model)`: `sağlayıcı/model` biçiminde. Kayıt yoksa `None` döner."""
    if not flow_var_mi() or not frappe.db.exists("DocType", FLOW_AYAR) or not frappe.db.exists("DocType", FLOW_MODEL):
        return None, None
    sonuc = []
    for alan in ("small_model", "default_model"):
        # `default_model` alanı Frappe'nin geliştirme dalındadır. Alan yoksa atlanır.
        ad = frappe.db.get_single_value(FLOW_AYAR, alan) if frappe.get_meta(FLOW_AYAR).has_field(alan) else None
        sonuc.append(frappe.db.get_value(FLOW_MODEL, ad, "model_id") if ad else None)
    return tuple(sonuc)


def flow_anahtar_degeri(kod: str) -> str | None:
    """Frappe ekranında girilen anahtarın değeri. Dönen değer yalnız `key_` ile başlayan değişkende tutulur."""
    return get_decrypted_password(FLOW_SAGLAYICI, kod, "api_key", raise_exception=False) or None


def flow_model_satirlari() -> list:
    """Açık sohbet modelleri. `Flow Model` kaydı kendi anahtarını taşıyabilir: Frappe 16'da ek anahtarların yeri orasıdır."""
    if not flow_var_mi() or not frappe.db.exists("DocType", FLOW_MODEL):
        return []
    # Sistem işi: bu kaydı yalnız sistem yöneticisi yönetir. Anahtar alanı okunmaz.
    return [
        dict(m)
        for m in frappe.get_all(
            FLOW_MODEL, filters={"enabled": 1, "embedding": 0}, fields=["name", "provider", "model_id", "base_url"], order_by="creation asc"
        )
    ]


def flow_model_anahtar_degeri(ad: str) -> str | None:
    """`Flow Model` kaydının kendi anahtarı. Kayıt sağlayıcının anahtarını kullanıyorsa `None` döner."""
    return get_decrypted_password(FLOW_MODEL, ad, "api_key", raise_exception=False) or None


def dis_kaynak(anahtar_kimligi: str) -> tuple | None:
    """Anahtar Frappe'nin kendi kaydında mı duruyor? `(kayıt türü, kayıt adı, kaynak)` döner. Kendi anahtarımızda `None` döner."""
    if anahtar_kimligi.startswith(flow_esleme.FLOW_MODEL_KIMLIK_ONEKI):
        return FLOW_MODEL, anahtar_kimligi[len(flow_esleme.FLOW_MODEL_KIMLIK_ONEKI) :], KAYNAK_FLOW_MODEL
    if anahtar_kimligi.startswith(flow_esleme.FLOW_KIMLIK_ONEKI):
        return FLOW_SAGLAYICI, anahtar_kimligi[len(flow_esleme.FLOW_KIMLIK_ONEKI) :], KAYNAK_FLOW
    return None


def dis_anahtar_degeri(anahtar_kimligi: str) -> str | None:
    """Frappe'nin kendi kaydındaki anahtarın değeri. Değer kopyalanmaz, her seferinde yerinden okunur."""
    tur, ad, _ = dis_kaynak(anahtar_kimligi)
    return flow_model_anahtar_degeri(ad) if tur == FLOW_MODEL else flow_anahtar_degeri(ad)


def parmak_izi(key_degeri: str) -> int:
    """Anahtarın değişip değişmediğini gösteren sayı. Frappe ekranındaki anahtarın sürüm sayacı yoktur."""
    # Yedi basamak 28 bittir: sayı `Int` sütununa sığar.
    return int(hashlib.sha256(key_degeri.encode()).hexdigest()[:7], 16)


# ---------------------------------------------------------------------------
# Depo
# ---------------------------------------------------------------------------


class FrappeDeposu:
    """Her istek için yeni bir nesne kurulur. Sağlayıcı listesi nesnenin ömrü boyunca saklanır, durum saklanmaz."""

    def __init__(self):
        self._saglayicilar: list | None = None
        self._flow_durumu: dict = {}
        self._model_satirlari: list = []
        # kimlik -> (parmak izi, son dört harf). Değeri okunamayan kayıtta `None` durur.
        self._dis_bilgi: dict = {}
        self._kendi_parmak: dict = {}
        # Frappe ekranında olup bu katmanın eşleyemediği sağlayıcılar ve modeller.
        self.flow_atlananlar: list = []

    def acik_mi(self) -> bool:
        return ayarlar()["etkin"]

    def simdi(self) -> float:
        return time.time()

    def saglayicilar(self) -> list:
        if self._saglayicilar is None:
            # Sistem işi: sağlayıcı ayarını yalnız sistem yöneticisi okur. Yanıta ayar çıkmaz.
            kendi = [saglayici_cevir(s) for s in frappe.get_all(SAGLAYICI, fields=SAGLAYICI_ALANLARI, order_by="sira asc, name asc")]
            satirlar = flow_satirlari()
            self._flow_durumu = {str(s.get("provider") or s.get("name")): bool(cint(s.get("enabled"))) for s in satirlar}
            modeller = flow_model_satirlari()
            # Kendi anahtarı olan model, sağlayıcı kaydı olmadan da çalışır. O sağlayıcı da listeye girer.
            for kod in dict.fromkeys(flow_esleme.model_saglayicisi(m) for m in modeller):
                if kod and kod not in self._flow_durumu:
                    satirlar.append({"name": kod, "provider": kod, "enabled": 1, "api": "", "base_url": None})
            flow = flow_esleme.flow_saglayicilari(satirlar, *flow_modelleri())
            self._saglayicilar = flow_esleme.birlestir(kendi, flow.saglayicilar)
            adresler = {s.kod: s.taban_adres.rstrip("/") for s in self._saglayicilar}
            atlananlar = list(flow.atlananlar)
            for m in modeller:
                kod = flow_esleme.model_saglayicisi(m)
                # Modelin adresi sağlayıcının adresinden farklıysa anahtar başka bir sunucuya aittir. O anahtar havuza girmez.
                if kod in adresler and m.get("base_url") and m["base_url"].rstrip("/") != adresler[kod]:
                    atlananlar.append({"kod": f"model:{m['name']}", "neden": "Modelin adresi sağlayıcının adresinden farklı."})
                elif kod in adresler:
                    self._model_satirlari.append(m)
            self.flow_atlananlar = atlananlar
        return list(self._saglayicilar)

    def _dis_anahtar(self, iskelet: AnahtarBilgisi, etkin: bool, durum_satiri) -> AnahtarBilgisi | None:
        """Frappe'nin kendi kaydındaki anahtarın bilgisi. Durum bizim tablomuzdan, değer Frappe'nin kaydından gelir."""
        if iskelet.kimlik not in self._dis_bilgi:
            key_degeri = dis_anahtar_degeri(iskelet.kimlik)
            self._dis_bilgi[iskelet.kimlik] = (parmak_izi(key_degeri), guvenlik.son_dort(key_degeri)) if key_degeri else None
            key_degeri = ""
        bilgi = self._dis_bilgi[iskelet.kimlik]
        if bilgi is None:
            return None
        # Durum satırı o anki anahtarın parmak izini taşır. Frappe ekranında anahtar yenilendiyse eski durum geçmez.
        guncel = bool(durum_satiri) and cint(durum_satiri.sir_surumu) == bilgi[0]
        return replace(
            iskelet,
            etkin=etkin,
            durum=durum_oku(durum_satiri) if guncel else AnahtarDurumu(),
            sir_surumu=bilgi[0],
            son_dort=bilgi[1],
        )

    def _kendi_parmagi(self, a: AnahtarBilgisi) -> int | None:
        isaret = (a.kimlik, a.sir_surumu)
        if isaret not in self._kendi_parmak:
            key_degeri = get_decrypted_password(ANAHTAR, a.kimlik, "api_key", raise_exception=False)
            self._kendi_parmak[isaret] = parmak_izi(key_degeri) if key_degeri else None
            key_degeri = ""
        return self._kendi_parmak[isaret]

    def anahtarlar(self, saglayici: str) -> list:
        self.saglayicilar()
        # Sistem işi: anahtar kaydını yalnız sistem yöneticisi okur. Şifreli değer bu sorguda yoktur.
        satirlar = frappe.get_all(ANAHTAR, filters={"saglayici": saglayici}, fields=ANAHTAR_ALANLARI, order_by="sira asc, etiket asc")
        durumlar = {s.name: s for s in satirlar}
        dis_kimlikleri = [flow_esleme.flow_anahtari(saglayici).kimlik] + [
            flow_esleme.flow_model_anahtari(m["name"], saglayici).kimlik for m in self._model_satirlari if flow_esleme.model_saglayicisi(m) == saglayici
        ]
        if self._flow_durumu or self._model_satirlari:
            # Frappe'nin kaydındaki anahtarın durum satırı adıyla okunur. Modelin sağlayıcısı sonradan değişmiş olabilir.
            for s_ in frappe.get_all(ANAHTAR, filters={"name": ("in", dis_kimlikleri)}, fields=ANAHTAR_ALANLARI):
                durumlar[s_.name] = s_
        dis = []
        if saglayici in self._flow_durumu:
            iskelet = flow_esleme.flow_anahtari(saglayici)
            dis.append(self._dis_anahtar(iskelet, self._flow_durumu[saglayici], durumlar.get(iskelet.kimlik)))
        for sira, m in enumerate(self._model_satirlari):
            if flow_esleme.model_saglayicisi(m) == saglayici:
                iskelet = flow_esleme.flow_model_anahtari(m["name"], saglayici, sira)
                dis.append(self._dis_anahtar(iskelet, True, durumlar.get(iskelet.kimlik)))
        dis = [a for a in dis if a is not None]
        kendi = [anahtar_cevir(s) for s in satirlar if (s.kaynak or KAYNAK_KENDI) == KAYNAK_KENDI]
        liste = sorted(dis + kendi, key=lambda a: (a.sira, a.etiket))
        if dis:
            # Aynı değer iki yerde yazılıysa bir kez sayılır: önce Frappe'nin sağlayıcı kaydı, sonra modeller, sonra kendi anahtarlarımız.
            dis_kimlikler = {a.kimlik for a in dis}
            # Kapalı anahtar tekrar sayımına girmez: kapalı bir kopya açık olanı listeden düşürmez.
            acik = [a for a in liste if a.etkin]
            kalan = set(flow_esleme.tekrarsizlar([(a.kimlik, a.sir_surumu if a.kimlik in dis_kimlikler else self._kendi_parmagi(a)) for a in acik]))
            liste = [a for a in liste if not a.etkin or a.kimlik in kalan]
        return liste

    def anahtar_degeri(self, anahtar_kimligi: str) -> str:
        if dis_kaynak(anahtar_kimligi):
            key_degeri = dis_anahtar_degeri(anahtar_kimligi)
        else:
            # Sistem işi: anahtar sunucuda okunur ve yalnız sağlayıcıya giden başlığa yazılır.
            key_degeri = get_decrypted_password(ANAHTAR, anahtar_kimligi, "api_key", raise_exception=False)
        if not key_degeri:
            raise ValueError("Anahtarın değeri okunamadı.")
        return key_degeri

    def _kilitle(self, anahtar_kimligi: str):
        return frappe.db.get_value(ANAHTAR, anahtar_kimligi, [*DURUM_ALANLARI, "sir_surumu"], as_dict=True, for_update=True)

    def _dis_satiri_ac(self, anahtar_kimligi: str) -> None:
        """Frappe'nin kendi kaydındaki anahtarın durum satırını açar. Satır anahtarın değerini taşımaz."""
        tur, ad, kaynak = dis_kaynak(anahtar_kimligi)
        if tur == FLOW_MODEL:
            saglayici = next((flow_esleme.model_saglayicisi(m) for m in flow_model_satirlari() if m["name"] == ad), None) or ad
            iskelet = flow_esleme.flow_model_anahtari(ad, saglayici)
        else:
            iskelet = flow_esleme.flow_anahtari(ad)
        frappe.db.savepoint("yz_dis_satiri")
        try:
            frappe.get_doc(
                {"doctype": ANAHTAR, "kimlik": anahtar_kimligi, "saglayici": iskelet.saglayici, "etiket": iskelet.etiket, "kaynak": kaynak, "sira": iskelet.sira}
                # Sistem işi: satırı sunucu açar. Kullanıcı bu tabloya yazamaz.
            ).insert(ignore_permissions=True)
        except (frappe.DuplicateEntryError, frappe.UniqueValidationError, frappe.QueryDeadlockError):
            # Aynı anda başka bir istek satırı açtı. O satır kullanılır.
            frappe.db.rollback(save_point="yz_dis_satiri")
        frappe.db.commit()

    def durum_guncelle(
        self, anahtar_kimligi: str, degistir: Callable[[AnahtarDurumu], AnahtarDurumu], sir_surumu: int | None = None
    ) -> AnahtarDurumu:
        dis = dis_kaynak(anahtar_kimligi)
        if dis and not frappe.db.exists(ANAHTAR, anahtar_kimligi):
            # Satır kilitli okumadan önce açılır. Olmayan satırı kilitlemek iki isteği birbirine kilitleyebilir.
            self._dis_satiri_ac(anahtar_kimligi)
        satir = self._kilitle(anahtar_kimligi)
        if satir is None:
            # Anahtar model çağrısı sürerken silindi. Yazılacak satır yoktur. Çağrının sonucu kaybolmaz.
            frappe.db.commit()
            return degistir(AnahtarDurumu())
        eski = durum_oku(satir)
        guncel = cint(satir.sir_surumu)
        if dis:
            key_degeri = dis_anahtar_degeri(anahtar_kimligi)
            guncel = parmak_izi(key_degeri) if key_degeri else None
            key_degeri = ""
            if guncel != cint(satir.sir_surumu):
                # Frappe ekranında anahtar yenilendi. Satırdaki durum eski anahtarındır.
                eski = AnahtarDurumu()
        if sir_surumu is not None and sir_surumu != guncel:
            # Anahtar bu arada değişti. Eski değerin sonucu yeni değeri işaretlemez. Kilit bırakılır.
            frappe.db.commit()
            return eski
        yeni = degistir(eski)
        alanlar = durum_alanlari(yeni)
        if dis:
            alanlar["sir_surumu"] = guncel or 0
        # Durum alanlarını yalnız sunucu yazar. Kayıt olayları ve değişiklik izi bu yazıda çalışmaz.
        frappe.db.set_value(ANAHTAR, anahtar_kimligi, alanlar, update_modified=False)
        frappe.db.commit()
        return yeni

    def gecis_yaz(self, kayit: GecisKaydi) -> None:
        frappe.get_doc(
            {
                "doctype": GECIS,
                "zaman": _kayit_ani(kayit.zaman),
                "kullanici": kayit.kullanici,
                "proje": kayit.proje,
                "ozellik": kayit.ozellik,
                "onceki_saglayici": kayit.onceki_saglayici,
                "onceki_anahtar": kayit.onceki_anahtar,
                "sonraki_saglayici": kayit.sonraki_saglayici,
                "sonraki_anahtar": kayit.sonraki_anahtar,
                "neden": kayit.neden,
                "bekleme_bitis": _kayit_ani(kayit.bekleme_bitis),
            }
            # Sistem işi: geçiş kaydını sunucu yazar. Kullanıcıların tabloda yazma izni yoktur.
        ).insert(ignore_permissions=True)
        frappe.db.commit()

    def kullanim_yaz(self, kayit: KullanimKaydi) -> None:
        an = _kayit_ani(kayit.zaman)
        frappe.get_doc(
            {
                "doctype": KULLANIM,
                "zaman": an,
                "gun": an.date(),
                "proje": kayit.proje,
                "kullanici": kayit.kullanici,
                "ozellik": kayit.ozellik,
                "saglayici": kayit.saglayici,
                "model": kayit.model,
                "anahtar_etiketi": kayit.anahtar_etiketi,
                "girdi_belirtec": kayit.girdi_belirtec,
                "cikti_belirtec": kayit.cikti_belirtec,
                "sonuc": kayit.sonuc,
                "sure_ms": kayit.sure_ms,
                "deneme": kayit.deneme,
                "onbellek_okuma": kayit.onbellek_okuma,
                "onbellek_yazma": kayit.onbellek_yazma,
            }
            # Sistem işi: kullanım kaydını sunucu yazar. Kullanıcıların tabloda yazma izni yoktur.
        ).insert(ignore_permissions=True)
        self._eski_kullanimi_sil()
        frappe.db.commit()

    def _eski_kullanimi_sil(self) -> None:
        """Saklama süresi dolan kullanım kayıtlarını siler. Silme yeni kayıt yazılırken ve günde bir kez yapılır.

        Zamanlanmış iş yoktur. Kayıt yalnız eklenen bir kayıttır: silmeyi yalnız bu sistem işi yapar.
        """
        gun = ayarlar()["kullanim_saklama_gunu"]
        bugun = today()
        if not gun or frappe.cache.get_value(SILME_ISARETI) == bugun:
            return
        frappe.db.delete(KULLANIM, {"gun": ("<", add_days(bugun, -gun))})
        frappe.cache.set_value(SILME_ISARETI, bugun)

    def gunluk_sinir(self, baglam: CagriBaglami) -> GunlukSinir:
        """Sınır istek sırasında sayılır. Sayaç tutan ya da sıfırlayan zamanlanmış iş yoktur."""
        ayar = ayarlar()
        proje_siniri = ayar["gunluk_proje_siniri"] if baglam.proje else 0
        kullanici_siniri = ayar["gunluk_kullanici_siniri"] if baglam.kullanici and baglam.proje else 0
        bugun = today()
        return GunlukSinir(
            proje_siniri=proje_siniri,
            proje_sayisi=frappe.db.count(KULLANIM, {"gun": bugun, "proje": baglam.proje, "sonuc": "tamam"}) if proje_siniri else 0,
            kullanici_siniri=kullanici_siniri,
            kullanici_sayisi=frappe.db.count(KULLANIM, {"gun": bugun, "kullanici": baglam.kullanici, "sonuc": "tamam"})
            if kullanici_siniri
            else 0,
        )
