"""Otomatik kuralların kayıt defteri: olay, koşullar, eylem.

Bütün kurallar `KURALLAR` listesindedir. Yeni kural eklemek için bu listeye bir kayıt eklenir.
- `olay`: Kural ne zaman bakar? `sabah` işi her gün bir kez, `eposta-sonucu` olay anında çalışır.
- `oku`: Kuralın baktığı kayıtlar. Okuyanlar `kural_kaynaklari.py` dosyasındadır.
- `kosullar`: Bütün koşullar doğruysa eylem yapılır. Her koşul küçük bir işlevdir ve ayrı denenir.
- `eylem`: `bildir` ekip içi bildirim yazar. `gorev-ac` sorumluya görev açar. `hatirlat` görev hatırlatmasıdır.
- `alici`: Haberi kim alır? Kayıttan sorumlu kişi ya da projenin yönetimi.
- `gun`: Kaç gün beklenir? İşletme sahibi ve operasyon bu sayıyı değiştirir. Sayısı olmayan kural beklemez.

Kurallar müşteriye hiçbir ileti göndermez. Eylem yalnız ekip içi bildirim ve görevdir.
İşi `sabah_isi.py` yapar. Projenin ayarı `kural_ayari.py` dosyasındadır.
"""

import datetime
from collections.abc import Callable
from dataclasses import dataclass, field

import frappe

from sales_partner_core.crm import kural_kaynaklari as kaynak
from sales_partner_core.crm.durum_gruplari import sonraki_is_gunu
from sales_partner_core.crm.kural_kaynaklari import Kayit

# Kural bundan daha eski bir bekleyişi bildirmez. İş günlerce çalışmazsa bu süre içindeki olaylar yine bildirilir.
GERIYE_BAKIS = 30
GUN_EN_AZ, GUN_EN_COK = 1, 30


@dataclass(frozen=True)
class Ortam:
    """Koşulların baktığı günler. `baslangic` kuralın bu projede çalışmaya başladığı gündür."""

    bugun: str
    baslangic: str
    gun: int = 0
    is_gunu: bool = False

    @property
    def en_erken(self) -> str:
        """Süresi bu günden önce dolan kayıt eskidir. İlk kurulumda toplu bildirimi bu sınır önler."""
        return max(self.baslangic, gun_ekle(self.bugun, -GERIYE_BAKIS))

    @property
    def okuma_siniri(self) -> str:
        """Sorgunun baktığı ilk gün. Hafta sonları için pay eklenir. Kesin kararı koşullar verir."""
        return gun_ekle(self.en_erken, -(self.gun + 2 * (self.gun // 5 + 1)))


def gun_ekle(gun: str, adet: int) -> str:
    return (datetime.date.fromisoformat(gun) + datetime.timedelta(days=adet)).isoformat()


def is_gunu_ekle(gun: str, adet: int) -> str:
    for _ in range(adet):
        gun = sonraki_is_gunu(gun)
    return gun


def hafta_sonu_mu(gun: str) -> bool:
    return datetime.date.fromisoformat(gun).weekday() >= 5


# --- Koşullar ----------------------------------------------------------------------


def _doldugu_gun(k: Kayit, o: Ortam) -> str:
    return is_gunu_ekle(k.gun, o.gun) if o.is_gunu else gun_ekle(k.gun, o.gun)


def suresi_doldu(k: Kayit, o: Ortam) -> bool:
    return _doldugu_gun(k, o) <= o.bugun


def yeni_olay(k: Kayit, o: Ortam) -> bool:
    """Süre, kural başladıktan sonra mı doldu? Eski kayıt toplu bildirim üretmez."""
    return _doldugu_gun(k, o) >= o.en_erken


def kapanmamis(k: Kayit, o: Ortam) -> bool:
    return not k.kapali


def aranabilir(k: Kayit, o: Ortam) -> bool:
    """Müşteri “Aramayın” demediyse doğrudur."""
    return not k.aramayin


def yanit_bekliyor(k: Kayit, o: Ortam) -> bool:
    """Sıra bizdeyse doğrudur: aday aranmadı ya da müşterinin yazısı yanıtlanmadı."""
    return k.bekliyor


def acik_gorevi_yok(k: Kayit, o: Ortam) -> bool:
    """Açık görevi olan adayı görev kuralları zaten hatırlatır. Aynı iş için ikinci bildirim yazılmaz."""
    return not k.acik_gorev


def sorumlusu_var(k: Kayit, o: Ortam) -> bool:
    return bool(k.sorumlu) and k.sorumlu_acik


def sorumlusu_yok(k: Kayit, o: Ortam) -> bool:
    """Sorumlu hiç yazılmadıysa ya da sorumlunun hesabı kapalıysa doğrudur."""
    return not sorumlusu_var(k, o)


# --- Cümleler ----------------------------------------------------------------------


def _gorev_gecikti(k: Kayit, o: Ortam) -> str:
    gecen = (datetime.date.fromisoformat(o.bugun) - datetime.date.fromisoformat(k.gun)).days
    return f"“{k.ad}” görevi {gecen} gündür gecikiyor. Sorumluyla konuşun."


def _aday_aranmadi(k: Kayit, o: Ortam) -> str:
    return f"“{k.ad}” adlı yeni aday {o.gun} iş günüdür aranmadı. Müşteriyi arayın."


def _sorumlu_yok(k: Kayit, o: Ortam) -> str:
    if k.adet:
        return f"{k.ad} adlı kişinin hesabı kapalı. Bu kişinin {k.adet} açık kaydı var. Kayıtlara yeni sorumlu seçin."
    ne = "talebinin" if k.tur == "talep" else "adlı adayın"
    return f"“{k.ad}” {ne} sorumlusu yok. Bir sorumlu seçin."


def _talep_bekliyor(k: Kayit, o: Ortam) -> str:
    return f"“{k.ad}” talebi {o.gun} iş günüdür yanıt bekliyor. Müşteriye yanıt yazın."


def _teklif_gorevi(k: Kayit, o: Ortam) -> str:
    """Açılan görevin başlığı."""
    return f"{kaynak.ARAMA_GOREVI} {k.kod} numaralı teklifin kararını sorun."


# --- Kayıt defteri -----------------------------------------------------------------


@dataclass(frozen=True)
class Kural:
    kod: str
    olay: str
    # Ekrandaki cümle. `{gun}` yerine projenin gün sayısı yazılır.
    cumle: str
    eylem: str
    alici: str
    oku: Callable | None = None
    kosullar: tuple[Callable[[Kayit, Ortam], bool], ...] = field(default=())
    metin: Callable[[Kayit, Ortam], str] | None = None
    # Bildirimin türü. Kişinin bildirim tercihi bu türe göre uygulanır.
    tur: str = "hatirlatma"
    gun: int | None = None
    is_gunu: bool = False
    acik: bool = True
    hafta_sonu: bool = False
    aciklama: str | None = None


KURALLAR: tuple[Kural, ...] = (
    Kural(
        kod="gorev-gunu",
        olay="sabah",
        cumle="Görevin günü gelince CRM sorumluya hatırlatır.",
        aciklama="Bu kural hafta sonu da çalışır.",
        eylem="hatirlat",
        alici="sorumlu",
        # Hatırlatmayı `bildirim.hatirlatmalari_uret` yazar. Koşullar da oradadır.
        hafta_sonu=True,
    ),
    Kural(
        kod="gorev-gecikti",
        olay="sabah",
        cumle="Görev {gun} gün gecikirse CRM yöneticiye haber verir.",
        eylem="bildir",
        alici="yonetim",
        oku=kaynak.geciken_gorevler,
        kosullar=(suresi_doldu, yeni_olay, kapanmamis, aranabilir),
        metin=_gorev_gecikti,
        gun=3,
    ),
    Kural(
        kod="aday-aranmadi",
        olay="sabah",
        cumle="Yeni aday {gun} iş günü aranmazsa CRM sorumluya haber verir.",
        aciklama="Adayın açık görevi varsa yalnız görev hatırlatılır.",
        eylem="bildir",
        alici="sorumlu",
        oku=kaynak.yeni_adaylar,
        kosullar=(suresi_doldu, yeni_olay, kapanmamis, aranabilir, yanit_bekliyor, acik_gorevi_yok, sorumlusu_var),
        metin=_aday_aranmadi,
        gun=1,
        is_gunu=True,
    ),
    Kural(
        kod="sorumlu-yok",
        olay="sabah",
        cumle="Adayın ya da destek talebinin sorumlusu yoksa CRM yöneticiye haber verir.",
        aciklama="Hesabı kapalı olan kişi de sorumlu sayılmaz. Destek talebinde müşteri desteği ekibi de haber alır.",
        eylem="bildir",
        alici="yonetim",
        oku=kaynak.sorumlusuzlar,
        kosullar=(yeni_olay, kapanmamis, aranabilir, sorumlusu_yok),
        metin=_sorumlu_yok,
        tur="atama",
    ),
    Kural(
        kod="teklif-karari",
        olay="sabah",
        cumle="Müşteri teklife {gun} gün içinde karar vermezse CRM sorumluya arama görevi açar.",
        eylem="gorev-ac",
        alici="sorumlu",
        oku=kaynak.karar_bekleyen_teklifler,
        kosullar=(suresi_doldu, yeni_olay, kapanmamis, aranabilir, sorumlusu_var),
        metin=_teklif_gorevi,
        gun=3,
    ),
    Kural(
        kod="talep-bekliyor",
        olay="sabah",
        cumle="Destek talebi {gun} iş günü yanıt beklerse CRM sorumluya haber verir.",
        aciklama="Talebin sorumlusu yoksa CRM yöneticiye ve müşteri desteği ekibine haber verir.",
        eylem="bildir",
        alici="sorumlu-ya-da-yonetim",
        oku=kaynak.bekleyen_talepler,
        kosullar=(suresi_doldu, yeni_olay, kapanmamis, yanit_bekliyor),
        metin=_talep_bekliyor,
        tur="talep",
        gun=1,
        is_gunu=True,
    ),
    Kural(
        kod="eposta-gitmedi",
        olay="eposta-sonucu",
        cumle="E-posta gönderilemezse CRM sorumluya haber verir.",
        aciklama="Bu haber sabahı beklemez.",
        eylem="bildir",
        alici="sorumlu",
        kosullar=(aranabilir,),
        tur="eposta-hatasi",
        hafta_sonu=True,
    ),
)


def kural(kod: str) -> Kural:
    return next(k for k in KURALLAR if k.kod == kod)


def uyar(k: Kural, kayit: Kayit, ortam: Ortam) -> bool:
    return all(kosul(kayit, ortam) for kosul in k.kosullar)


# --- E-posta olayı -----------------------------------------------------------------


def eposta_gitmedi(gonderim) -> None:
    """E-posta gönderilemedi. Kaydın sorumlusuna o anda bildirim yazar. Hata, gönderimin sonucunu bozmaz."""
    from sales_partner_core.crm import bildirim, kural_ayari
    from sales_partner_core.crm.eposta_sonucu import NEDENLER

    k = kural("eposta-gitmedi")
    proje = _gonderimin_projesi(gonderim)
    if not proje or not kural_ayari.acik(proje, k.kod):
        return
    frappe.db.savepoint("sp_eposta_kurali")
    try:
        kayit = kaynak.gonderimin_kaydi(gonderim)
        if not kayit or not uyar(k, kayit, Ortam(bugun=kayit.gun, baslangic=kayit.gun)):
            return
        ne_oldu, neden = (NEDENLER.get(gonderim.neden) or NEDENLER["kuyruk"])[:2]
        bildirim.bildirim_yaz(
            kayit.sorumlu,
            k.tur,
            f"“{kayit.ad}” kaydındaki e-postaya bakın. {ne_oldu} {neden}",
            kayit.tur,
            kayit.kod,
            kaynak=f"{k.kod}:{kayit.iz}",
        )
    except Exception:  # noqa: BLE001 - bildirimin hatası gönderimin durumunu geri almamalıdır
        frappe.db.rollback(save_point="sp_eposta_kurali")
        frappe.log_error(title="Otomatik kural çalışmadı: eposta-gitmedi", message=frappe.get_traceback(with_context=False))


def _gonderimin_projesi(gonderim) -> str | None:
    from sales_partner_core.crm.eposta import gonderimin_projesi

    return gonderimin_projesi(gonderim)
