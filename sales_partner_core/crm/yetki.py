"""CRM uçlarının yetki bağlamı.

Kural sözleşmedeki kuraldır. Yönetim ekibi projenin bütün kayıtlarını görür.
Ortak ve ağ lideri yalnız sorumlusu olduğu kaydı görür. Görülemeyen kayıt 404 döner.

Rol önce `SP Kullanici Profili` kaydından okunur. Profil yoksa Frappe rollerine bakılır.
Okuma ve yazma Frappe'nin izin denetiminden geçer. Bu yüzden kullanıcının Frappe CRM rolü de olmalıdır.
Yönetim ekibi için bu rol `Sales Manager`, ortak ve ağ lideri için `Sales User` rolüdür.

tradehub_core kuruluysa beş CRM modül rolü de tanınır: `CRM Owner`, `CRM Operations`, `CRM Accountant`,
`CRM Network Leader` ve `CRM Partner`. Ağ lideri kendi kayıtlarını ve liderliğini yaptığı satış ekiplerinin
üyelerinin kayıtlarını görür. Ekipler tradehub_core'un `Sales Team` tablosundan okunur.

Yazma izni role göre değişir. Kural tek yerdedir: `YAZMA_YASAKLARI` tablosu ve `yazma_izni` işlevi.
Muhasebe kayıtları okur, yalnız teklifin durumunu değiştirir ve abonelik ödemesine karar verir.
Muhasebenin yazma isteği 403 `salt-okur` alır. Muhasebe destek talebine de yazamaz.
İşletme sahibi ve operasyon görebildiği her kaydı siler ve geri alır. Silinen kayıt geri alınabilir: `silme.py`.
Ortak ve ağ lideri yalnız kendi yazdığı notu ve görüşmeyi, kendisinin açtığı görevi siler. Kendi sildiğini geri alır.
Eski kuralda operasyon hiçbir şey silemiyordu. Kural 29 Aralık 2026 Salı günü değişti.
Operasyon kayıt birleştiremez. Birleştirme geri alınamaz. Bu istek 403 `silemez` alır.
Hazır yanıtı yalnız işletme sahibi, operasyon ve müşteri desteği değiştirir.
Müşteri desteği talebi, kişiyi, kurumu, adayı ve görevi yazar. Fırsatı ve teklifi yalnız okur.
Kaydın sorumlusunu değiştiremez, silemez, birleştiremez ve içe aktaramaz. Hakediş uçlarına hiç giremez.
Her yazma ucu işe başlamadan önce `yazma_izni` işlevini çağırır.
"""

from functools import cached_property
from urllib.parse import unquote

import frappe

from sales_partner_core.baglam import (
    VARSAYILAN_PROJE_AYARI,  # noqa: F401  Eski içe aktarmalar bu adı bu dosyadan okur.
    ApiHatasi,
    Baglam,
    ProjeBelirsiz,
    baglam_al,
    profil_yok,
    proje_belirsiz,
    varsayilan_proje,
    yetki_yok,
)
from sales_partner_core.crm import silme_deposu

# Profili olmayan kullanıcının rolü. İlk eşleşen satır geçerlidir.
ROL_ESLEMESI = (
    # Platform yöneticisi her zaman sahiptir.
    (("System Manager", "Marketplace Admin"), "sahip"),
    # CRM modül rolleri eski takma adlardan önce gelir. Geniş rol dar rolden önce yazılır.
    (("CRM Owner",), "sahip"),
    (("CRM Operations",), "operasyon"),
    (("CRM Accountant",), "muhasebe"),
    (("CRM Network Leader",), "ag-lideri"),
    (("CRM Partner",), "ortak"),
    # Eski takma adlar.
    (("Sales Manager",), "sahip"),
    (("Saha Ekip Lideri",), "ag-lideri"),
    (("Saha Pazarlama", "Sales User"), "ortak"),
)

IZIN_YOK = "Bu işlemi yapma izniniz yok. Gerekirse yöneticinize haber verin."

# Yazma işleri. Her yazma ucu bu adlardan birini `yazma_izni` işlevine verir.
# "kayit" işi adayı, kişiyi, kurumu, görevi, notu, randevuyu ve görüşmeyi kapsar.
# "firsat" işi fırsatı açmayı, değiştirmeyi, aşamasını seçmeyi ve adayı fırsata dönüştürmeyi kapsar.
# Kaydın satış temsilcisini değiştirme kapısı bu listede değildir. O kapı `devir.yeni_sorumlu` işlevidir ve `sorumlu_atayabilir` iznine bakar.
# "teklif-ekle" işi teklifi hazırlamayı, düzenlemeyi, müşteriye göndermeyi ve web bağlantısını kapsar.
# "destek" işi destek talebini açmayı, değiştirmeyi, yanıtlamayı ve iç notu kapsar.
# "sil" işi kayıt silmeyi, "kendi-sil" işi notu, görüşmeyi ve görevi silmeyi ve silineni geri almayı kapsar.
# "ek" işi kayda dosya eklemeyi, "ek-sil" işi dosyayı silmeyi kapsar.
# "teklif-karari-duzelt" işi yazılmış kabul ya da ret kararını gerekçeyle değiştirmeyi kapsar.
# "odeme-karari" işi abonelik ödemesini onaylamayı ve reddetmeyi kapsar.
YAZMA_ISLERI = (
    "kayit",
    "firsat",
    "sil",
    "kendi-sil",
    "birlestir",
    "ice-aktar",
    "ek",
    "ek-sil",
    "teklif-ekle",
    "teklif-durumu",
    "teklif-karari-duzelt",
    "odeme-karari",
    "eposta",
    "destek",
    "hazir-yanit",
)
# Hazır yanıtı işletme sahibi, operasyon ve müşteri desteği yönetir. Öteki roller örnek API'deki genel reddi alır.
HAZIR_YANIT_YASAGI = "Bu bilgiyi görme izniniz yok."
# Muhasebe rolü CRM kayıtlarını yalnız okur. Kod ve cümle ön yüzün örnek API'sindekiyle aynıdır.
SALT_OKUR = ("salt-okur", "Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir.")
# Kararı yönetim düzeltir. Ortak ve ağ lideri kararı yazar ama geri alamaz.
KARAR_DUZELTEMEZ = ("yetki-yok", "Bu kararı yalnız yönetim düzeltir. Karar yanlışsa yöneticinize haber verin.")
# Birleştirme geri alınamaz. Bu yüzden yalnız işletme sahibi, ortak ve ağ lideri birleştirir.
SILEMEZ = ("silemez", "Operasyon rolü kayıt birleştiremez.")
# Müşteri desteği satışın kaydını okur ama değiştirmez.
DESTEK_FIRSATI_OKUR = ("salt-okur", "Müşteri desteği rolü fırsatı ve teklifi değiştiremez. Yalnız okuyabilir.")
DESTEK_BIRLESTIREMEZ = ("silemez", "Müşteri desteği rolü kayıt birleştiremez.")
DESTEK_SILEMEZ = ("silemez", "Müşteri desteği rolü kayıt silemez.")
# Rolün yapamadığı yazma işleri. Değer hata kodu ve kullanıcıya dönen cümledir. Tabloda olmayan iş serbesttir.
YAZMA_YASAKLARI: dict[str, dict[str, tuple[str, str]]] = {
    "muhasebe": {
        "kayit": SALT_OKUR,
        "firsat": SALT_OKUR,
        "sil": SALT_OKUR,
        "kendi-sil": SALT_OKUR,
        "birlestir": SALT_OKUR,
        "ice-aktar": SALT_OKUR,
        "ek": SALT_OKUR,
        "ek-sil": SALT_OKUR,
        "destek": SALT_OKUR,
        "teklif-ekle": SALT_OKUR,
        # Örnek API bu işte muhasebeyi durdurmaz. Sunucu durdurur. Gerekçe README'deki rol tablosundadır.
        "eposta": ("yetki-yok", "Muhasebe rolü e-posta gönderemez."),
        "hazir-yanit": ("yetki-yok", HAZIR_YANIT_YASAGI),
    },
    "operasyon": {"birlestir": SILEMEZ},
    "destek": {
        "firsat": DESTEK_FIRSATI_OKUR,
        "teklif-ekle": DESTEK_FIRSATI_OKUR,
        "teklif-durumu": DESTEK_FIRSATI_OKUR,
        "teklif-karari-duzelt": KARAR_DUZELTEMEZ,
        "sil": DESTEK_SILEMEZ,
        "kendi-sil": DESTEK_SILEMEZ,
        "birlestir": DESTEK_BIRLESTIREMEZ,
        "ek-sil": DESTEK_SILEMEZ,
        "ice-aktar": ("yetki-yok", "Müşteri desteği rolü içe aktarma yapamaz."),
        "odeme-karari": ("yetki-yok", "Müşteri desteği rolü ödemeye karar veremez."),
    },
    "ag-lideri": {"hazir-yanit": ("yetki-yok", HAZIR_YANIT_YASAGI), "teklif-karari-duzelt": KARAR_DUZELTEMEZ},
    "ortak": {"hazir-yanit": ("yetki-yok", HAZIR_YANIT_YASAGI), "teklif-karari-duzelt": KARAR_DUZELTEMEZ},
}


def yazma_izni(b: Baglam, is_: str) -> None:
    """Rol bu yazma işini yapamıyorsa 403 verir. Kayda göre izin ayrıca denetlenir.

    Bu işlev yalnız rol koşuluna bakar. Kaydı görme kuralı depodadır.
    Kayda yazma iznini Frappe ve `kilitli_belge` denetler.
    """
    if is_ not in YAZMA_ISLERI:
        raise ValueError(f"Tanınmayan yazma işi: {is_}")
    yasak = YAZMA_YASAKLARI.get(b.rol, {}).get(is_)
    if yasak:
        raise ApiHatasi(403, *yasak)


# Rol tablosu. `GET /crm/izinler` ucu bu tabloyu döner. Ekran düğmeyi bu yanıta göre gösterir.
# Ortak ve ağ lideri yalnız görebildiği kayda yazar. Kapsamı her uç ayrıca denetler.
_BUTUN_IZINLER = {
    "kayit_yazabilir": True,
    # Fırsatı ve teklifi yazma izni. Müşteri desteği ikisini de yalnız okur.
    "firsat_yazabilir": True,
    # Satış raporu, huni, tutar toplamları ve kazanma oranı. Müşteri desteği bunları görmez.
    "satis_raporu_gorebilir": True,
    # Yönetim silmesi: görülebilen her kayıt silinir ve geri alınır.
    "kayit_silebilir": True,
    # Kişinin kendi yazdığı not ve görüşme, kendisinin açtığı görev.
    "kendi_kaydini_silebilir": True,
    # Silinen kayıtların listesi. Silinen bilgi kişisel veridir, listeyi yalnız yönetim görür.
    "silinenleri_gorebilir": True,
    "kayit_birlestirebilir": True,
    "ice_aktarabilir": True,
    "teklif_durumu_degistirebilir": True,
    "odeme_onaylayabilir": True,
    "ayar_yonetebilir": True,
    "hazir_yanit_yonetebilir": True,
    "sorumlu_atayabilir": True,
    # Hakediş, prim ve ödeme bilgisi. Asıl kapı `baglam.hakedis_kapisi` işlevidir.
    "hakedis_gorebilir": True,
    # Ürün kataloğunu yalnız işletme sahibi ve operasyon yönetir.
    "urun_yonetebilir": True,
    # Otomatik kuralları yalnız işletme sahibi ve operasyon açar, kapatır ve ayarlar.
    "kural_yonetebilir": True,
}
_ORTAK_IZINLERI = {
    **_BUTUN_IZINLER,
    "kayit_silebilir": False,
    "silinenleri_gorebilir": False,
    "odeme_onaylayabilir": False,
    "ayar_yonetebilir": False,
    "hazir_yanit_yonetebilir": False,
    "sorumlu_atayabilir": False,
    "urun_yonetebilir": False,
    "kural_yonetebilir": False,
}
ROL_IZINLERI = {
    "sahip": _BUTUN_IZINLER,
    "muhasebe": {
        "kayit_yazabilir": False,
        "firsat_yazabilir": False,
        "satis_raporu_gorebilir": True,
        "hakedis_gorebilir": True,
        "kayit_silebilir": False,
        "kendi_kaydini_silebilir": False,
        "silinenleri_gorebilir": False,
        "kayit_birlestirebilir": False,
        "ice_aktarabilir": False,
        "teklif_durumu_degistirebilir": True,
        "odeme_onaylayabilir": True,
        "ayar_yonetebilir": False,
        "hazir_yanit_yonetebilir": False,
        "sorumlu_atayabilir": False,
        "urun_yonetebilir": False,
        "kural_yonetebilir": False,
    },
    "operasyon": {
        **_BUTUN_IZINLER,
        "kayit_birlestirebilir": False,
        "odeme_onaylayabilir": False,
        "ayar_yonetebilir": False,
    },
    # Satış sonrası destek ekibi. Destek talebini ve hazır yanıtı yönetir, satışı yalnız okur.
    "destek": {
        "kayit_yazabilir": True,
        "firsat_yazabilir": False,
        "satis_raporu_gorebilir": False,
        "hakedis_gorebilir": False,
        "kayit_silebilir": False,
        "kendi_kaydini_silebilir": False,
        "silinenleri_gorebilir": False,
        "kayit_birlestirebilir": False,
        "ice_aktarabilir": False,
        "teklif_durumu_degistirebilir": False,
        "odeme_onaylayabilir": False,
        "ayar_yonetebilir": False,
        "hazir_yanit_yonetebilir": True,
        # Bu izin adayın ve kaydın sorumlusudur. Destek talebini atama kuralı `destek.ATAYAN_ROLLER` listesindedir.
        "sorumlu_atayabilir": False,
        "urun_yonetebilir": False,
        "kural_yonetebilir": False,
    },
    "ag-lideri": _ORTAK_IZINLERI,
    "ortak": _ORTAK_IZINLERI,
}


def izinler(b: Baglam) -> dict[str, bool]:
    """Oturumdaki kullanıcının CRM izinleri. Sunucu izinleri rolden hesaplar."""
    return dict(ROL_IZINLERI[b.rol])


def ekran_izinleri(b: Baglam) -> dict[str, bool]:
    """Ekranın okuduğu izinler. Silinen kaydın tablosu kurulmadıysa silme düğmeleri görünmez.

    Kapanma yalnız ekran içindir. Dosya silme ve not düzeltme aynı rol iznini okur ve tablosuz da çalışır.
    `silme_kurulu` bir rol izni değildir. Ekran, izni olmayan rolü kurulumu bitmemiş siteden onunla ayırır.
    """
    kurulu = silme_deposu.hazir()
    izin = {**izinler(b), "silme_kurulu": kurulu}
    if not kurulu:
        izin.update(dict.fromkeys(("kayit_silebilir", "kendi_kaydini_silebilir", "silinenleri_gorebilir"), False))
    return izin


def satis_toplami_gorur(b: Baglam) -> bool:
    """Satış toplamlarını ve kazanma oranını görebilir mi? Tek fırsatın kendi tutarı bu kuralın dışındadır."""
    return izinler(b)["satis_raporu_gorebilir"]


def satis_raporu_izni(b: Baglam) -> Baglam:
    """Satış raporunun, huninin ve tutar tablosunun kapısı. Göremeyen rol 403 alır."""
    return izin_gerekli(b, "satis_raporu_gorebilir")


def izin_gerekli(b: Baglam, izin: str) -> Baglam:
    """İzni olmayan rol 403 `yetki-yok` alır."""
    if not izinler(b)[izin]:
        raise yetki_yok()
    return b


def sahip_baglami(b: Baglam) -> Baglam:
    """Ayar ekranlarını yalnız işletme sahibi görür ve değiştirir. Başka rol 403 alır."""
    return izin_gerekli(b, "ayar_yonetebilir")


def projesinde(satir_projesi: str | None, proje: str | None) -> bool:
    """Satır bu projenin mi? Projesi yazılmamış eski satır sitenin varsayılan projesine aittir.

    Kural projeye göre ayrılan bütün ayarlarda aynıdır: ürün, hazır yanıt, e-posta hesabı ve özel alan.
    Varsayılan proje belirsizse projesi yazılmamış satırı hiçbir proje görmez.
    """
    if not proje:
        return False
    return satir_projesi == proje or (not satir_projesi and varsayilan_proje() == proje)


def kullanicinin_projesi(kullanici: str | None) -> str | None:
    """Kullanıcının projesi. Profili olmayan kullanıcının projesi sitenin varsayılan projesidir.

    Oturumu olmayan işler bu işlevi kullanır: arka plan işi, belge kancası ve Mailgun bildirimi.
    """
    # Sistem işi: profil tablosu iç eşlemedir. Yanıta yalnız projenin kodu çıkar.
    proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": kullanici}, "proje") if kullanici else None
    return proje or varsayilan_proje()


def acik_resim(adres: str | None) -> str | None:
    """Profil resminin yayımlanabilen adresi. Yalnız sitenin herkese açık dosyası döner.

    Başka sitedeki resim, ekranı açan kişiyi o siteye bildirir. Gizli dosyayı da başka kullanıcı açamaz.
    """
    adres = (adres or "").strip()
    # Tarayıcı `..` parçasını çözer. O zaman adres resmi değil, sitenin başka bir ucunu açar.
    cozulen = unquote(adres)
    if not adres.startswith("/files/") or ".." in cozulen.split("/") or "\\" in cozulen:
        return None
    return adres


def crm_baglami() -> Baglam:
    """Oturum yoksa 401 verir. Profil de CRM rolü de yoksa 403 verir.

    Profili olmayan kullanıcının projesi `varsayilan_proje` işlevinden gelir. Proje belirlenemiyorsa 403 döner.
    Profili olmayan sistem yöneticisinin bağlamını `baglam_al` kurar: varsayılan projenin sahibi.
    Öteki profilsiz kullanıcının rolü burada Frappe CRM rollerinden bulunur.
    """
    try:
        return baglam_al()
    except ProjeBelirsiz:
        # Proje belirlenemediyse yanıt eksik ayarı söyler. O yanıt olduğu gibi döner.
        raise
    except ApiHatasi as h:
        if h.kod != "profil-yok":
            raise
    kullanici = frappe.session.user
    roller = set(frappe.get_roles(kullanici))
    for frappe_rolleri, rol in ROL_ESLEMESI:
        if roller.intersection(frappe_rolleri):
            proje = varsayilan_proje()
            if not proje:
                raise proje_belirsiz()
            ad = frappe.db.get_value("User", kullanici, "full_name") or kullanici
            # Profili olmayan kullanıcının ortak kodu yoktur. Kodu kendi kullanıcı adıdır.
            return Baglam(kullanici=kullanici, ad=ad, rol=rol, proje=proje, ortak_kodu=None)
    raise profil_yok()


def satis_ekibi_var() -> bool:
    """tradehub_core'un satış ekibi tablosu kurulu mu?

    ERPNext de `Sales Team` adında bir tablo getirir. O tabloda ekip lideri ve üyeleri yoktur.
    """
    return bool(frappe.db.exists("DocType", "Sales Team Member")) and frappe.get_meta("Sales Team").has_field("leader")


class Kisiler:
    """Kullanıcı, sorumlu kodu ve ad eşlemesi. Bir istek boyunca yaşar.

    Sözleşmedeki `sahip_kodu` ortağın kodudur. Ortak kodu olmayan kullanıcının kodu kullanıcı adıdır.
    """

    def __init__(self, b: Baglam):
        self.b = b
        # Sistem işi: profil tablosu iç eşlemedir. Kullanıcıların bu tabloda okuma izni yoktur.
        # Yanıta yalnız sorumlu kodu ve ad çıkar.
        satirlar = frappe.get_all(
            "SP Kullanici Profili",
            fields=["kullanici", "rol", "proje", "ortak_kodu"],
            limit=5000,
        )
        self.profiller = {s.kullanici: s for s in satirlar}
        self._kullanici = {s.ortak_kodu: s.kullanici for s in satirlar if s.ortak_kodu}
        # Ortak kodu tabloda tekil değildir. Aynı kod iki projede varsa çağıranın projesindeki kullanıcı geçerlidir.
        self._kullanici.update({s.ortak_kodu: s.kullanici for s in satirlar if s.ortak_kodu and s.proje == b.proje})
        self._adlar: dict[str, str] = {}
        self._resimler: dict[str, str | None] = {}

    def kod(self, kullanici: str | None) -> str:
        if not kullanici:
            return ""
        profil = self.profiller.get(kullanici)
        return (profil.ortak_kodu if profil else None) or kullanici

    def kodu_var(self, kod: str) -> bool:
        """Bu değer bir sorumlunun kodu mu? Ortak kodu olmayan kullanıcının kodu e-posta adresidir."""
        return kod in self._kullanici or kod in self.profiller

    def kimlik(self, kullanici: str | None) -> str:
        """Kullanıcının sözleşmedeki kimliği: ortağın kodu ya da `personel:` önekiyle e-posta adresi.

        Denetim kaydının kişi süzgeci ve destek talebinin sorumlu kodu bu kimliği kullanır.
        """
        if not kullanici:
            return ""
        profil = self.profiller.get(kullanici)
        return profil.ortak_kodu if profil and profil.ortak_kodu else f"personel:{kullanici}"

    def kullanici(self, kod) -> str | None:
        """Sorumlu kodunun kullanıcısı. Kod tanınmıyorsa `None` döner."""
        if not isinstance(kod, str) or not kod:
            return None
        if kod in self._kullanici:
            return self._kullanici[kod]
        return kod if frappe.db.exists("User", {"name": kod, "enabled": 1}) else None

    def adlari_yukle(self, kullanicilar) -> None:
        eksik = {k for k in kullanicilar if k and k not in self._adlar}
        if not eksik:
            return
        # Sistem işi: satış kullanıcısı başka kullanıcının `User` kaydını okuyamaz.
        # Yanıta yalnız ad, soyad ve profil resminin adresi çıkar.
        alanlar = ["name", "full_name", "user_image"]
        for s in frappe.get_all("User", filters={"name": ("in", list(eksik))}, fields=alanlar):
            self._adlar[s.name] = s.full_name or s.name
            self._resimler[s.name] = acik_resim(s.user_image)
        for k in eksik:
            self._adlar.setdefault(k, "Çözüm ortağı")

    def ad(self, kullanici: str | None) -> str:
        if not kullanici:
            return "Çözüm ortağı"
        self.adlari_yukle([kullanici])
        return self._adlar[kullanici]

    def resim(self, kullanici: str | None) -> str | None:
        """Kişinin profil resminin adresi. Resmi yoksa `None` döner. Ekran o zaman adın baş harflerini çizer."""
        if not kullanici:
            return None
        self.adlari_yukle([kullanici])
        return self._resimler.get(kullanici)

    @cached_property
    def ekip(self) -> set[str]:
        """Ağ liderinin liderliğini yaptığı etkin satış ekiplerinin kendi projesindeki üyeleri. Lider listede yoktur.

        Ekipler tradehub_core'un `Sales Team` tablosundadır. Tablo yoksa ya da rol ağ lideri değilse küme boştur.
        """
        if self.b.rol != "ag-lideri" or not satis_ekibi_var():
            return set()
        # Sistem işi: ekip üyeliği kapsamı belirler. Yanıta ekip listesi çıkmaz.
        ekipler = frappe.get_all("Sales Team", filters={"leader": self.b.kullanici, "is_active": 1}, pluck="name")
        if not ekipler:
            return set()
        uyeler = frappe.get_all(
            "Sales Team Member",
            filters={"parenttype": "Sales Team", "parent": ("in", ekipler)},
            pluck="agent",
            limit=5000,
        )
        # Satış ekibi projeyi denetlemez. Öteki projenin satışçısı ekipte olsa da kayıtları lidere açılmaz.
        return {u for u in uyeler if u and u != self.b.kullanici and self.projesi(u) == self.b.proje}

    def ekip_kaydi(self, sahip: str | None) -> bool:
        """Kayıt, ağ liderinin ekibindeki bir üyenin kaydı mı?"""
        return bool(sahip) and sahip in self.ekip

    @cached_property
    def varsayilan_proje(self) -> str | None:
        return varsayilan_proje()

    def projesi(self, kullanici: str | None) -> str | None:
        """Kullanıcının projesi. Profili olmayan kullanıcının projesi sitenin varsayılan projesidir.

        Profili olmayan sorumlunun kaydı Frappe CRM ekranından gelmiştir. Sorumlusu olmayan kayıt da böyledir.
        Sitede iki proje varsa ve `sp_varsayilan_proje` ayarı yoksa bu kayıtların projesi belirsizdir.
        """
        profil = self.profiller.get(kullanici) if kullanici else None
        return profil.proje if profil else self.varsayilan_proje

    def gorebilir(self, sahip: str | None) -> bool:
        """Kaydın sorumlusu oturumdaki ortak mı, ya da kayıt yönetim ekibinin projesinde mi.

        Projesi belirsiz kaydı hiçbir projenin yönetim ekibi görmez. Böylece kayıt öteki projeye sızmaz.
        """
        if not self.b.personel:
            return bool(sahip) and (sahip == self.b.kullanici or sahip in self.ekip)
        return self.projesi(sahip) == self.b.proje

    def sorumlular(self) -> list[dict]:
        """Yönetim ekibinin kayıt atayabileceği kişiler: projedeki ortaklar ve ağ liderleri."""
        secilen = [
            p
            for p in self.profiller.values()
            if p.rol in ("ortak", "ag-lideri") and p.ortak_kodu and (not self.b.proje or p.proje == self.b.proje)
        ]
        self.adlari_yukle([p.kullanici for p in secilen])
        return [{"kod": p.ortak_kodu, "ad": self._adlar[p.kullanici]} for p in secilen]

    def atanabilenler(self) -> list[dict]:
        """`sorumlular` listesinin hesabı açık olanları. Kapalı hesaba yeni kayıt verilmez. Rapor eski temsilciyi de gösterir."""
        kisiler = self.sorumlular()
        kullanicilar = {k["kod"]: self.kullanici(k["kod"]) for k in kisiler}
        # Sistem işi: yalnız hesabın açık olup olmadığı okunur. Yanıta çıkmaz.
        acik = set(frappe.get_all("User", filters={"name": ("in", list(kullanicilar.values())), "enabled": 1}, pluck="name", limit=5000)) if kisiler else set()
        return [k for k in kisiler if kullanicilar[k["kod"]] in acik]
