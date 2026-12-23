"""Dosyayı sayfa sayfa veren kaynaklar. Hiçbiri dosyanın tamamını belleğe almaz.

| Dosya türü | Nasıl okunur? | Sayfa nedir? |
|---|---|---|
| PDF | `pypdf` ile sayfa sayfa. | PDF'in kendi sayfası. Metni olmayan sayfa tek sayfalık PDF olarak modele gider. |
| docx, xlsx | Sıkıştırılmış dosya akış olarak çözülür. Metin diskteki geçici dosyaya yazılır. | Yaklaşık 3000 harflik bölüm. |
| html, metin, csv, md | Dosya bayt pencereleriyle okunur. | 16.000 baytlık pencere. |
| Görsel | Dosya tek sayfadır ve modele görsel olarak gider. | Tek sayfa. |

Frappe 16'da Flow varsa docx ve görsel için Frappe'nin kendi metin çıkarıcısı kullanılır (`frappe.flow.knowledge.extract.extract_file`).
O işlev dosyanın tamamını belleğe alır ve sayfa numarası vermez. Bu yüzden yalnız küçük dosyada ve PDF dışında kullanılır.
"""

from __future__ import annotations

import hashlib
import io
import math
import os
import re
import tempfile
import zipfile
from xml.etree.ElementTree import iterparse

from sales_partner_core.yapay_zeka.cekirdek.belge import Sayfa
from sales_partner_core.yapay_zeka.cekirdek.turler import EK_GORSEL, EK_PDF, Ek

OKUMA_PENCERESI = 1024 * 1024
METIN_PENCERESI = 16000
BOLUM_HARFI = 3000
# pypdf okunan nesneleri bellekte tutar. Okuyucu bu kadar sayfada bir yeniden açılır: bellek sınırlı kalır.
PDF_YENILEME = 100
# Frappe'nin metin çıkarıcısı dosyanın tamamını belleğe alır. Bu boyutun üstünde kullanılmaz.
FLOW_EN_BUYUK_DOSYA = 20 * 1024 * 1024
# Tek sayfalık ek bu boyutu aşarsa sayfa okunamayan sayfa sayılır.
EK_EN_BUYUK = 8 * 1024 * 1024
METIN_UZANTILARI = ("txt", "md", "csv", "html", "htm", "json", "xml", "log")
GORSEL_UZANTILARI = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}
DESTEKLENEN_UZANTILAR = ("pdf", "docx", "xlsx", *METIN_UZANTILARI, *GORSEL_UZANTILARI)
_ETIKET = re.compile(r"<[^>]{0,2000}>")
_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def dosya_ozeti(yol: str) -> str:
    """Dosyanın SHA-256 özeti. Dosya pencere pencere okunur."""
    ozet = hashlib.sha256()
    with open(yol, "rb") as dosya:
        while True:
            parca = dosya.read(OKUMA_PENCERESI)
            if not parca:
                break
            ozet.update(parca)
    return ozet.hexdigest()


class PdfKaynagi:
    def __init__(self, yol: str, ozet: str):
        self.yol, self.ozet = yol, ozet
        self._okuyucu = None
        self._pencere = None
        self._dosya = None
        self._sayfa_sayisi = None

    def _ac(self, no: int):
        from pypdf import PdfReader

        pencere = (no - 1) // PDF_YENILEME
        if self._okuyucu is None or pencere != self._pencere:
            self.kapat()
            self._dosya = open(self.yol, "rb")
            self._okuyucu = PdfReader(self._dosya)
            self._pencere = pencere
        return self._okuyucu

    def kapat(self) -> None:
        if self._dosya:
            self._dosya.close()
        self._dosya = self._okuyucu = None

    def sayfa_sayisi(self) -> int:
        if self._sayfa_sayisi is None:
            self._sayfa_sayisi = len(self._ac(1).pages)
        return self._sayfa_sayisi

    def sayfa(self, no: int) -> Sayfa:
        from pypdf import PdfWriter

        sayfa = self._ac(no).pages[no - 1]
        try:
            metin = (sayfa.extract_text() or "").strip()
        except Exception:  # noqa: BLE001 - bozuk sayfa belgenin kalanını durdurmaz, sayfa metinsiz sayılır
            metin = ""
        if metin:
            return Sayfa(no, metin=metin)
        # Metni olmayan sayfa taranmış sayfadır. Sayfa tek sayfalık PDF olarak modele gider.
        yazici, tampon = PdfWriter(), io.BytesIO()
        yazici.add_page(sayfa)
        yazici.write(tampon)
        veri = tampon.getvalue()
        if len(veri) > EK_EN_BUYUK:
            return Sayfa(no)
        return Sayfa(no, ek=Ek(tur=EK_PDF, mime="application/pdf", veri=veri, ad=f"sayfa-{no}.pdf"))


class MetinKaynagi:
    """Düz metin ve HTML. Sayfa, dosyanın 16.000 baytlık bir penceresidir."""

    def __init__(self, yol: str, ozet: str, html: bool = False):
        self.yol, self.ozet, self._html = yol, ozet, html
        self._boyut = os.path.getsize(yol)

    def sayfa_sayisi(self) -> int:
        return max(1, math.ceil(self._boyut / METIN_PENCERESI))

    def sayfa(self, no: int) -> Sayfa:
        with open(self.yol, "rb") as dosya:
            dosya.seek((no - 1) * METIN_PENCERESI)
            metin = dosya.read(METIN_PENCERESI).decode("utf-8", errors="replace")
        if self._html:
            metin = _ETIKET.sub(" ", metin)
        return Sayfa(no, metin=metin.strip())


class BolumKaynagi:
    """Metin parçaları üreten bir kaynağı diskteki geçici dosyaya yazar ve bölüm bölüm okur."""

    def __init__(self, ozet: str, parcalar):
        self.ozet = ozet
        self._dosya = tempfile.TemporaryFile()
        self._konumlar: list = []
        tampon, harf = [], 0
        for parca in parcalar:
            tampon.append(parca)
            harf += len(parca)
            if harf >= BOLUM_HARFI:
                self._yaz("".join(tampon))
                tampon, harf = [], 0
        if tampon:
            self._yaz("".join(tampon))

    def _yaz(self, metin: str) -> None:
        veri = metin.encode("utf-8")
        self._dosya.seek(0, os.SEEK_END)
        self._konumlar.append((self._dosya.tell(), len(veri)))
        self._dosya.write(veri)

    def sayfa_sayisi(self) -> int:
        return len(self._konumlar)

    def sayfa(self, no: int) -> Sayfa:
        konum, uzunluk = self._konumlar[no - 1]
        self._dosya.seek(konum)
        return Sayfa(no, metin=self._dosya.read(uzunluk).decode("utf-8").strip())

    def kapat(self) -> None:
        self._dosya.close()


class GorselKaynagi:
    def __init__(self, yol: str, ozet: str, mime: str):
        self.yol, self.ozet, self._mime = yol, ozet, mime

    def sayfa_sayisi(self) -> int:
        return 1

    def sayfa(self, no: int) -> Sayfa:
        if os.path.getsize(self.yol) > EK_EN_BUYUK:
            return Sayfa(no)
        with open(self.yol, "rb") as dosya:
            return Sayfa(no, ek=Ek(tur=EK_GORSEL, mime=self._mime, veri=dosya.read(), ad=os.path.basename(self.yol)))


def docx_parcalari(yol: str):
    """Word belgesinin paragraflarını akış olarak verir. Belgenin XML'i belleğe alınmaz."""
    with zipfile.ZipFile(yol) as arsiv, arsiv.open("word/document.xml") as xml:
        paragraf: list = []
        for _, oge in iterparse(xml, events=("end",)):
            if oge.tag == f"{_W}t" and oge.text:
                paragraf.append(oge.text)
            elif oge.tag == f"{_W}p":
                if paragraf:
                    yield "".join(paragraf) + "\n"
                paragraf = []
                oge.clear()


def xlsx_parcalari(yol: str):
    """Excel dosyasının satırlarını akış olarak verir."""
    from openpyxl import load_workbook

    kitap = load_workbook(yol, read_only=True, data_only=True)
    try:
        for sayfa in kitap.worksheets:
            yield f"Sayfa: {sayfa.title}\n"
            for satir in sayfa.iter_rows(values_only=True):
                hucreler = [str(h) for h in satir if h is not None]
                if hucreler:
                    yield " | ".join(hucreler) + "\n"
    finally:
        kitap.close()


def flow_metni(dosya_kaydi) -> str | None:
    """Frappe 16'da Flow varsa dosyanın metnini Frappe'nin kendi çıkarıcısıyla alır. Yoksa `None` döner.

    Çıkarıcı Frappe'nin iç işlevidir ve sürümle değişebilir. Bu yüzden her hata "çıkarıcı yok" sayılır.
    """
    try:
        from frappe.flow.knowledge.extract import extract_file
    except ImportError:
        return None
    try:
        return extract_file(dosya_kaydi) or None
    except Exception:  # noqa: BLE001 - Frappe'nin iç işlevi: hata olursa kendi okuyucumuz kullanılır
        return None


def kaynak_ac(yol: str, dosya_kaydi=None):
    """Dosyanın türüne göre kaynağı kurar. Desteklenmeyen türde `ValueError` verir."""
    uzanti = os.path.splitext(yol)[1].lower().lstrip(".")
    if uzanti not in DESTEKLENEN_UZANTILAR:
        raise ValueError("desteklenmeyen-tur")
    # Özet okuyucunun adını da taşır. Okuyucu değişirse sayfa sınırları değişir: eski parça sonuçları kullanılmaz.
    ham_ozet = dosya_ozeti(yol)
    ozet = f"{ham_ozet}:{uzanti}"
    kucuk = os.path.getsize(yol) <= FLOW_EN_BUYUK_DOSYA
    if uzanti == "pdf":
        return PdfKaynagi(yol, ozet)
    if uzanti in ("docx", *GORSEL_UZANTILARI) and dosya_kaydi is not None and kucuk:
        # Hazır altyapı önce: Frappe'nin çıkarıcısı docx tablolarını ve görseldeki yazıyı da okur.
        metin = flow_metni(dosya_kaydi)
        if metin:
            return BolumKaynagi(f"{ham_ozet}:flow", (metin[i : i + BOLUM_HARFI] for i in range(0, len(metin), BOLUM_HARFI)))
    if uzanti == "docx":
        return BolumKaynagi(ozet, docx_parcalari(yol))
    if uzanti == "xlsx":
        return BolumKaynagi(ozet, xlsx_parcalari(yol))
    if uzanti in GORSEL_UZANTILARI:
        return GorselKaynagi(yol, ozet, GORSEL_UZANTILARI[uzanti])
    return MetinKaynagi(yol, ozet, html=uzanti in ("html", "htm"))
