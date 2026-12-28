"""Şirket posta sunucusuna güvenli bağlantı: izin verilen sunucular, adres denetimi ve salt okunur IMAP.

Kullanıcı sunucu adı yazamaz. Sunucu, e-posta adresinin alan adından ve yöneticinin listesinden gelir.
Liste `SP Eposta Ayarlari.posta_sunuculari` alanındadır. Her satır bir eşlemedir: `ornek.com = mail.ornek.com`.

Sunucunun iç ağa istek atması üç kuralla önlenir:
- Yönetici yalnız gerçek alan adı yazabilir. IP adresi, `localhost`, tek parçalı ad ve iç ağ adı kabul edilmez.
- Ad çözülünce bütün adresleri genel internet adresi olmalıdır. Bir adres bile iç ağdaysa bağlantı kurulmaz.
- Bağlantı ada değil, denetlenen adrese açılır. Ad iki çözümleme arasında değişse de başka yere gidilmez.

Kapı her zaman 993'tür. TLS ve sertifika denetimi kapatılamaz. Kutu yalnız okunur açılır: hiçbir işaret değişmez.
Bu modül parolayı saklamaz ve günlüğe yazmaz. Hata sınıfları sunucunun yanıt metnini taşımaz.
"""

import contextlib
import imaplib
import ipaddress
import re
import socket
import ssl

KAPI = 993
SURE_SINIRI = 10
KLASOR = "INBOX"
SATIR_SINIRI = 10
# Bir e-postanın okunan en büyük boyu. Daha büyük e-postanın yalnız başı okunur.
ILETI_SINIRI = 15 * 1024 * 1024

_PARCA = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
ALAN_ADI = re.compile(rf"^(?=.{{4,253}}$)(?:{_PARCA}\.)+(?:[a-z]{{2,63}}|xn--[a-z0-9-]{{2,59}})$")
ADRES = re.compile(r"^[^@\s\"'<>(),:;\\\[\]\x00-\x1f\x7f]{1,64}@([^@\s]+)$")
# Genel internette çözülmeyen ya da yalnız iç ağda anlamı olan son ekler.
IC_AG_EKLERI = ("local", "internal", "intranet", "lan", "corp", "home", "localhost", "localdomain", "home.arpa")
# Girişin geçici olarak reddedildiğini söyleyen yanıt kodları. Bu yanıtlar parolanın yanlış olduğunu göstermez.
GECICI_KODLAR = ("[UNAVAILABLE]", "[INUSE]", "[LIMIT]", "[SERVERBUG]", "[CONTACTADMIN]")


class SunucuyaUlasilamadi(Exception):
    """Sunucu bulunamadı, bağlantı kurulamadı ya da sunucu geçici olarak yanıt vermedi."""


class IletiOkunamadi(Exception):
    """Sunucu çalışıyor ama bu e-postayı vermiyor. Sonraki denemede de vermez, bu yüzden e-posta atlanır."""


class GirisReddedildi(Exception):
    """Sunucu adresi ya da parolayı kabul etmedi."""


# --- İzin verilen sunucular ----------------------------------------------------------


def ad_gecerli(ad: str) -> bool:
    """Gerçek bir alan adı mı? IP adresi, tek parçalı ad ve iç ağ adı geçersizdir."""
    if not isinstance(ad, str) or not ALAN_ADI.match(ad):
        return False
    return not any(ad.endswith(f".{ek}") for ek in IC_AG_EKLERI)


def listeyi_coz(metin: str | None) -> tuple[dict[str, str], str | None]:
    """Ayar metnini `alan adı -> sunucu` sözlüğüne çevirir. Hata varsa ilk hatanın cümlesini de döner."""
    esleme: dict[str, str] = {}
    hata = None
    satirlar = [s.strip() for s in (metin or "").splitlines() if s.strip()]
    if len(satirlar) > SATIR_SINIRI:
        hata = f"En çok {SATIR_SINIRI} posta sunucusu yazabilirsiniz."
    for sira, satir in enumerate(satirlar[:SATIR_SINIRI], 1):
        alan, ayrac, sunucu = (p.strip().lower() for p in satir.partition("="))
        if not ayrac or not alan or not sunucu:
            cumle = "Alan adını, eşittir işaretini ve posta sunucusunu yazın."
        elif not ad_gecerli(alan):
            cumle = "Alan adı geçerli değil. Örneğin: ornek.com"
        elif not ad_gecerli(sunucu):
            cumle = "Posta sunucusunun adı geçerli değil. Örneğin: mail.ornek.com"
        elif alan in esleme:
            cumle = "Bu alan adını iki kez yazdınız."
        else:
            esleme[alan] = sunucu
            continue
        hata = hata or f"Şirket posta sunucuları, {sira}. satır: {cumle}"
    return esleme, hata


def adresin_alani(adres: str) -> str | None:
    """E-posta adresinin alan adı. Adres geçerli değilse `None` döner."""
    eslesme = ADRES.match(adres or "")
    return eslesme.group(1).lower() if eslesme else None


# --- Adres denetimi ------------------------------------------------------------------


def _genel_adres(adres) -> bool:
    """Adres genel internette mi? İçine IPv4 adresi gömülü IPv6 adresi kabul edilmez."""
    if not adres.is_global or adres.is_multicast or adres.is_reserved or adres.is_unspecified:
        return False
    return adres.version == 4 or not (adres.ipv4_mapped or adres.sixtofour or adres.teredo)


def adresleri_coz(sunucu: str) -> list[str]:
    """Sunucunun denetlenmiş IP adresleri. Ad çözülmezse ya da bir adres iç ağdaysa `SunucuyaUlasilamadi` verir."""
    if not ad_gecerli(sunucu):
        raise SunucuyaUlasilamadi
    try:
        satirlar = socket.getaddrinfo(sunucu, KAPI, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError) as hata:
        raise SunucuyaUlasilamadi from hata
    adresler = list(dict.fromkeys(s[4][0] for s in satirlar))
    try:
        if not adresler or not all(_genel_adres(ipaddress.ip_address(a)) for a in adresler):
            raise SunucuyaUlasilamadi
    except ValueError as hata:
        raise SunucuyaUlasilamadi from hata
    return adresler


def ayari_denetle(yeni: str | None, eski: str | None) -> tuple[str | None, str | None]:
    """Yöneticinin yazdığı listeyi denetler. `(düzgün yazılmış liste, None)` ya da `(None, hata cümlesi)` döner.

    Yalnız yeni yazılan sunucunun adresi çözülür. Böylece kısa bir ağ kesintisi öteki ayarların kaydını durdurmaz.
    """
    esleme, hata = listeyi_coz(yeni)
    if hata:
        return None, hata
    bilinen = set(listeyi_coz(eski)[0].values())
    for sunucu in dict.fromkeys(esleme.values()):
        if sunucu in bilinen:
            continue
        try:
            adresleri_coz(sunucu)
        except SunucuyaUlasilamadi:
            return None, f"“{sunucu}” sunucusu internette bulunamadı. Sunucunun adını denetleyin."
    return "\n".join(f"{alan} = {sunucu}" for alan, sunucu in esleme.items()) or None, None


# --- IMAP ----------------------------------------------------------------------------


class _SabitAdresliIMAP(imaplib.IMAP4_SSL):
    """Bağlantıyı denetlenen adrese açar. Sertifika yine sunucunun adıyla denetlenir."""

    def __init__(self, sunucu: str, adresler: list[str]):
        self._adresler = adresler
        super().__init__(sunucu, KAPI, ssl_context=ssl.create_default_context(), timeout=SURE_SINIRI)

    def _create_socket(self, timeout):
        son_hata: OSError | None = None
        for adres in self._adresler:
            try:
                yuva = socket.create_connection((adres, KAPI), timeout)
            except OSError as hata:
                son_hata = hata
                continue
            try:
                return self.ssl_context.wrap_socket(yuva, server_hostname=self.host)
            except BaseException:
                yuva.close()
                raise
        raise son_hata or OSError("adres yok")


def baglan(sunucu: str):
    """Sunucuya bağlanır. Ad her bağlantıda yeniden çözülür ve denetlenir."""
    adresler = adresleri_coz(sunucu)
    try:
        return _SabitAdresliIMAP(sunucu, adresler)
    except (OSError, imaplib.IMAP4.error) as hata:
        raise SunucuyaUlasilamadi from hata


def _gecici(yanit) -> bool:
    """Sunucu reddin geçici olduğunu söylüyor mu?"""
    return any(kod in str(yanit).upper() for kod in GECICI_KODLAR)


def _gir(imap, adres: str, password: str) -> None:
    """Giriş yapar. Değişkenin adı `password` olmalıdır: Frappe hata kaydında bu adı maskeler."""
    try:
        if "AUTH=PLAIN" in imap.capabilities:
            # Bu yöntem Türkçe harfli parolayı da taşır ve parolayı komut metnine koymaz.
            imap.authenticate("PLAIN", lambda _: f"\0{adres}\0{password}".encode())
        else:
            imap.login(adres, password)
    except imaplib.IMAP4.abort:
        raise SunucuyaUlasilamadi from None
    except imaplib.IMAP4.error as hata:
        if _gecici(hata):
            raise SunucuyaUlasilamadi from None
        raise GirisReddedildi from None
    except UnicodeError:
        raise GirisReddedildi from None
    except OSError:
        raise SunucuyaUlasilamadi from None


@contextlib.contextmanager
def kutu(sunucu: str, adres: str, password: str):
    """Kutuyu yalnız okunur açar ve `Kutu` verir. Çıkışta bağlantı kapanır."""
    imap = baglan(sunucu)
    try:
        _gir(imap, adres, password)
        yield Kutu(imap)
    finally:
        with contextlib.suppress(Exception):
            imap.logout()


class Kutu:
    """Açık posta kutusu. Bütün okumalar `EXAMINE` ve `BODY.PEEK` iledir. E-posta okunmadı olarak kalır."""

    def __init__(self, imap):
        self._imap = imap
        veri = self._sor(imap.status, KLASOR, "(UIDVALIDITY UIDNEXT)")
        metin = b" ".join(p for p in veri if isinstance(p, bytes)).decode("ascii", "replace")
        gecerlilik, siradaki = (re.search(rf"{ad} (\d+)", metin) for ad in ("UIDVALIDITY", "UIDNEXT"))
        if not gecerlilik or not siradaki:
            raise SunucuyaUlasilamadi
        self._sor(imap.select, KLASOR, True)
        self.gecerlilik = int(gecerlilik.group(1))
        self.siradaki = int(siradaki.group(1))

    @staticmethod
    def _sor(is_, *girdiler) -> list:
        try:
            tur, veri = is_(*girdiler)
        except (OSError, imaplib.IMAP4.error) as hata:
            raise SunucuyaUlasilamadi from hata
        if tur != "OK":
            raise SunucuyaUlasilamadi
        return veri

    def yeniler(self, baslangic: int, sinir: int) -> list[int]:
        """`baslangic` ve sonrasındaki numaralar, küçükten büyüğe. `n:*` araması yeni yoksa son e-postayı döner, o elenir."""
        veri = self._sor(self._imap.uid, "SEARCH", None, f"UID {int(baslangic)}:*")
        numaralar = {int(p) for parca in veri if parca for p in parca.split()}
        return sorted(n for n in numaralar if n >= baslangic)[:sinir]

    def _oku(self, numara: int, bolum: str) -> bytes | None:
        """E-postanın bir bölümünü okur. Sunucunun reddi kopmadan ayrılır: kopmada kutu durur, retde e-posta atlanır."""
        try:
            tur, veri = self._imap.uid("FETCH", str(int(numara)), f"(BODY.PEEK[{bolum}]<0.{ILETI_SINIRI}>)")
        except (OSError, imaplib.IMAP4.abort) as hata:
            raise SunucuyaUlasilamadi from hata
        except imaplib.IMAP4.error as hata:
            # Sunucu isteği `BAD` yanıtıyla reddetti.
            raise (SunucuyaUlasilamadi if _gecici(hata) else IletiOkunamadi) from None
        if tur != "OK":
            raise SunucuyaUlasilamadi if _gecici(veri) else IletiOkunamadi
        return next((p[1] for p in veri if isinstance(p, tuple) and isinstance(p[1], bytes)), None)

    def baslik(self, numara: int) -> bytes | None:
        """E-postanın başlık satırları. E-posta silindiyse `None` döner."""
        return self._oku(numara, "HEADER")

    def ileti(self, numara: int) -> bytes | None:
        """E-postanın tamamı. E-posta silindiyse `None` döner."""
        return self._oku(numara, "")
