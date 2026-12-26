"""Yapay zekâ isteklerinin denetim kaydı: kim, ne zaman, hangi özelliği, hangi kayıt için istedi.

Her yapay zekâ isteği CRM denetim kaydına bir satır yazar. Tablo `SP CRM Denetim` tablosudur.
Satırı işletme sahibi `GET /crm/denetim-kaydi` ucundan okur. Proje yalıtımı o uçtaki kuraldır.

Satır şunları taşır: kullanıcı, zaman, proje, özellik, kaydın türü ve kodu, cevabı veren (`kural` ya da `model`),
kural yedekse nedeninin kodu, sağlayıcının ve modelin adı, girdi ve çıktı belirteci (token) sayıları.
Satır şunları taşımaz: istemin metni, modelin cevabı, kaydın alan değerleri, kaydın adı ve anahtar.

Sağlayıcının ve modelin adı her zaman saklanır. Okuyana yalnız görme izni varsa döner.
Kural `asistan/canli.py` dosyasındaki `adlari_gorur` işlevidir.

`GET` isteğinde yazılan satır: Frappe `GET` isteğinin yazdıklarını geri alır.
Bu yüzden yazan işlev Frappe'ye yazıyı kesinleştirmesini söyler: `frappe.local.flags.commit`.
Satır yazılamazsa cevap yine döner. Hata Frappe'nin hata kaydına yazılır.
"""

from __future__ import annotations

import re
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, replace

import frappe
from frappe.utils import cint

from sales_partner_core.asistan import canli
from sales_partner_core.baglam import Baglam
from sales_partner_core.crm import denetim as crm_denetim
from sales_partner_core.crm.yetki import crm_baglami
from sales_partner_core.yapay_zeka.cekirdek import uretim

EYLEM = "yapay-zeka"
HATA_BASLIGI = "Yapay zekâ denetim kaydı yazılamadı"
NOKTA = "sp_yz_denetim"
# Özellik -> (ekranda yazan ad, cümlenin içindeki ad).
OZELLIKLER = {
    "aciklama": ("Açıklama", "açıklama"),
    "ozet": ("Özet", "özet"),
    "alan-onerisi": ("Alan önerisi", "alan önerisi"),
    "form-onerisi": ("Form önerisi", "form önerisi"),
    "taslak": ("Taslak", "taslak"),
    "siradaki-adim": ("Sıradaki adım önerisi", "sıradaki adım önerisi"),
    "akilli-suzgec": ("Akıllı süzgeç", "akıllı süzgeç"),
    "rapor-anlatisi": ("Rapor anlatısı", "rapor anlatısı"),
    "kartvizit": ("Kartvizit okuma", "kartvizit okuması"),
    "belge-cozumleme": ("Belge çözümlemesi", "belge çözümlemesi"),
}
OZELLIK_BASLIKLARI = {kod: baslik for kod, (baslik, _) in OZELLIKLER.items()}
OZELLIK_ADLARI = {kod: ad for kod, (_, ad) in OZELLIKLER.items()}
KAYNAK_CUMLELERI = {uretim.URETIM_MODEL: "Cevabı model yazdı.", uretim.URETIM_KURAL: "Cevabı kurallar hazırladı."}
# Bu özelliklerin kurallı cevabı yoktur. Model okuyamazsa satır bunu söyler.
KURALSIZ_CUMLELER = {"kartvizit": "Kartvizit okunamadı."}
# Kayıt olmayan isteklerin türü: süzgecin ekranı, raporun kodu, belge işinin kodu ve kodu olmayan kartvizit.
TUR_LISTE, TUR_RAPOR, TUR_BELGE_ISI, TUR_KARTVIZIT = "liste", "rapor", "belge-isi", "kartvizit"
KAYIT_ON_EKI = "crm-"
# Hakediş kaydının kimliği kod biçimindedir. Örnek: `2026-10`, `ODM-0001`. Başka biçim satıra yazılmaz.
KOD_DESENI = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,63}")


@dataclass
class Iz:
    """Bir isteğin sağlayıcı tarafı: cevabı veren sağlayıcı, model ve harcanan belirteç. İçerik taşımaz."""

    saglayici: str = ""
    model: str = ""
    girdi: int = 0
    cikti: int = 0


_IZ: ContextVar[Iz | None] = ContextVar("sp_yz_denetim_izi", default=None)


@contextmanager
def izle():
    """Blok içindeki model cevaplarını toplar. Özellik çalıştırıcısı cevabı `cevabi_kaydet` ile bildirir."""
    iz = Iz()
    jeton = _IZ.set(iz)
    try:
        yield iz
    finally:
        _IZ.reset(jeton)


def cevabi_kaydet(saglayici: str | None, model: str | None, girdi: int = 0, cikti: int = 0) -> None:
    """Modelin cevabını isteğin izine yazar. İz açık değilse hiçbir şey yapmaz. Saklanan cevapta belirteç sıfırdır."""
    iz = _IZ.get()
    if iz is None:
        return
    iz.saglayici, iz.model = saglayici or iz.saglayici, model or iz.model
    iz.girdi += cint(girdi)
    iz.cikti += cint(cikti)


def kayit_kimligi(nesne: str, kimlik: str | None) -> tuple[str, str | None]:
    """Açıklama ucunun nesnesinden kaydın türü ve kodu. Satıra yalnız denetlenmiş kod yazılır.

    - Kayıt türünde (`crm-aday`) tür `aday` olur ve kod kaydın kodudur. Uç kaydı bulmuş ve göstermiştir.
    - Sayıda kod sayının kodudur. Uç tanınmayan sayıyı reddeder.
    - Listede ve raporda adresteki kimlik okunmaz: uç o değere bakmaz. Satıra sabit kimlik yazılır.
    - Hakediş türünde kimlik yalnız kod biçimindeyse yazılır. Serbest metin satıra giremez.
    """
    from sales_partner_core.yapay_zeka import aciklama

    if nesne in aciklama.KAYIT_NESNELERI:
        return nesne[len(KAYIT_ON_EKI) :], kimlik
    if nesne == aciklama.SAYI_NESNESI:
        return nesne, kimlik
    if nesne in aciklama.NESNELER:
        return nesne, aciklama.TUM
    return nesne, kimlik if isinstance(kimlik, str) and KOD_DESENI.fullmatch(kimlik) else None


def _yaz(b: Baglam, ozellik_adi: str, kayit_turu: str | None, kayit_kodu: str | None, kaynak: str, neden_kodu: str | None, iz: Iz) -> None:
    son_cumle = KURALSIZ_CUMLELER.get(ozellik_adi, uretim.NEDEN_CUMLELERI[neden_kodu]) if neden_kodu else KAYNAK_CUMLELERI[kaynak]
    crm_denetim.denetim_yaz(
        b,
        EYLEM,
        f"yapay zekâdan {OZELLIK_ADLARI[ozellik_adi]} istedi. {son_cumle}",
        # Kaydın adı yazılmaz: ad kaydın bir alan değeridir.
        ek={
            "kayit_turu": kayit_turu,
            "kayit_kodu": kayit_kodu,
            "yz_ozellik": ozellik_adi,
            "yz_kaynak": kaynak,
            "yz_neden": neden_kodu,
            "yz_saglayici": iz.saglayici or None,
            "yz_model": iz.model or None,
            "yz_girdi_belirtec": iz.girdi,
            "yz_cikti_belirtec": iz.cikti,
        },
    )


def _guvenle(yaz_) -> None:
    """Yazma işini çalıştırır. İş hata verirse yazdığını geri alır ve hatayı kayda yazar. Hata dışarı çıkmaz."""
    try:
        frappe.db.savepoint(NOKTA)
        yaz_()
    except Exception:  # noqa: BLE001 - denetim kaydı yazılamadı diye yapay zekâ cevabı düşmemelidir
        # Kayda değişken değerleri yazılmaz. Yalnız hatanın yeri ve türü yazılır. İz geri almadan önce alınır.
        iz_metni = frappe.get_traceback(with_context=False)
        try:
            frappe.db.rollback(save_point=NOKTA)
        except Exception:  # noqa: BLE001 - geri alma noktası kalmamış olabilir: hata yine kayda yazılmalıdır
            pass
        try:
            frappe.log_error(title=HATA_BASLIGI, message=iz_metni)
        except Exception:  # noqa: BLE001 - hata kaydı da yazılamadı: cevap yine dönmelidir
            pass
    # Frappe `GET` isteğinin yazdıklarını geri alır. Bayrak satırın ya da hata kaydının kalmasını sağlar.
    frappe.local.flags.commit = True


def istegi_yaz(b: Baglam, ozellik_adi: str, kayit, govde: dict, iz: Iz | None = None) -> None:
    """Bir özellik isteğini denetim kaydına yazar. `govde` özelliğin cevabıdır: cevabı vereni ve nedenini taşır.

    `kayit` gövdeden kaydın türünü ve kodunu çıkaran işlevdir. İşlev hata verirse cevap yine döner.
    """

    def yaz_() -> None:
        kayit_turu, kayit_kodu = kayit(govde)
        kaynak = uretim.tek_ad(govde.get("uretim"))
        neden_kodu = (govde.get("uretim_nedeni") or {}).get("kod") if kaynak == uretim.URETIM_KURAL else None
        _yaz(b, ozellik_adi, kayit_turu, kayit_kodu, kaynak, neden_kodu, iz or Iz())

    _guvenle(yaz_)


def belge_calismasini_yaz(proje: str | None, isi: str, harcanan) -> None:
    """Belge çözümleme çalışmasını denetim kaydına yazar. Arka plan işi çağırır: oturum işi başlatan kullanıcıdır.

    `harcanan` bu çalışmanın harcadığı belirteci döner: `(girdi, çıktı)`. Yazılacak bir şey yoksa `None` döner.
    Satır çalışma bitince yazılır: harcanan belirteç ancak o zaman bellidir. Bir iş birkaç sağlayıcıyla çalışabilir.
    Bu yüzden satırda sağlayıcının ve modelin adı yoktur. Adlar kullanım kaydındadır: `SP YZ Kullanim`.
    """

    def yaz_() -> None:
        sayilar = harcanan()
        if sayilar is None:
            return
        b = replace(crm_baglami(), proje=proje)
        _yaz(b, "belge-cozumleme", TUR_BELGE_ISI, isi, uretim.URETIM_MODEL, None, Iz(girdi=cint(sayilar[0]), cikti=cint(sayilar[1])))

    _guvenle(yaz_)


def satir_gorunumleri(satirlar: list, kullanici: str) -> list:
    """Denetim satırlarının `yapay_zeka` alanları, satır sırasıyla. Yapay zekâ isteği olmayan satırın alanı `None` olur.

    Sağlayıcının ve modelin adı yalnız görme izni olan okura döner. İzin yoksa alanlar gövdede hiç yer almaz.
    İzin, listede yapay zekâ satırı varsa bir kez sorulur.
    """
    adlar_gorunur = None
    sonuc = []
    for s in satirlar:
        if s.eylem != EYLEM:
            sonuc.append(None)
            continue
        if adlar_gorunur is None:
            adlar_gorunur = bool(canli.adlari_gorur(kullanici))
        govde = {
            "ozellik": s.yz_ozellik,
            "ozellik_adi": OZELLIK_BASLIKLARI.get(s.yz_ozellik, s.yz_ozellik),
            "kayit_turu": s.kayit_turu or None,
            "kaynak": s.yz_kaynak,
            "neden_kodu": s.yz_neden or None,
            "girdi_belirtec": cint(s.yz_girdi_belirtec),
            "cikti_belirtec": cint(s.yz_cikti_belirtec),
        }
        if adlar_gorunur:
            govde.update({"saglayici": s.yz_saglayici or None, "model": s.yz_model or None})
        sonuc.append(govde)
    return sonuc
