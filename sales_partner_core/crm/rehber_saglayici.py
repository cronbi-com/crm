"""Google Kişiler ve Microsoft Kişiler ile konuşan katman. Eşitleme kuralı burada değil, `rehber.py` dosyasındadır.

İki sağlayıcının kaydı aynı sade biçime çevrilir:
`{"kimlik", "ad", "eposta", "telefon", "unvan", "kurum", "crm_kodu", "ham"}`.
`ham` sağlayıcının kendi kaydıdır. Kişinin öteki numaraları ve adresleri değişmeden geri yazılsın diye saklanır.

Kaynaklar: Google People API (`people.connections`, `people:batch...`) ve Microsoft Graph (`/me/contacts`, `/$batch`).
İstek yalnız bu iki servise gider. Her istek süre sınırı taşır.
"""

import json
import time
from urllib.parse import quote, urlencode

import frappe
import requests

from sales_partner_core.crm import baglanti

PEOPLE = "https://people.googleapis.com/v1"
GOOGLE_HESABI = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_ALANLARI = "names,emailAddresses,phoneNumbers,organizations,clientData,metadata"
# Yalnız kullanıcının kendi yazdığı bilgi okunur. Google yoksa kişinin herkese açık profilini de karıştırır.
GOOGLE_KAYNAGI = "READ_SOURCE_TYPE_CONTACT"
# Google'daki kişinin hangi CRM kaydı için açıldığını gösteren işaret. Değeri `_isaret` kurar.
GOOGLE_ISARETI = "sales_partner_crm"
GRAPH_ALANLARI = (
    "id,givenName,middleName,surname,displayName,emailAddresses,mobilePhone,businessPhones,homePhones,jobTitle,companyName"
)
# Microsoft kişisi başka klasöre taşınınca kimliği değişmesin.
GRAPH_BASLIGI = {"Prefer": 'IdType="ImmutableId"'}
# Microsoft'taki kişinin hangi CRM kaydı için açıldığını gösteren işaret. Numara sabittir, değişirse eski işaret bulunmaz.
GRAPH_ISARETI = "String {7d1f3c52-8a0e-4b67-9c1d-2f5e6a9b0c34} Name SalesPartnerCrmKodu"
GOOGLE_TOPLU, GOOGLE_SILME = 200, 500
# Microsoft bir kutuda aynı anda dört isteğe izin verir. Daha büyük parçanın kalanı geri çevrilir ve bekler.
GRAPH_TOPLU = 4
# Kişiler adresin içinde gider. Bu sayı adresin uzunluğunu sınırlar.
GOOGLE_TAZE_OKUMA = 50
# Toplu yazma uzun sürebilir. Yanıt kaybolursa kişinin açılıp açılmadığı bilinmez.
YAZMA_SURESI = 60
# Sağlayıcı "çok istek geldi" derse iş bekler ve yeniden dener. Daha uzun bekleme isteyen yanıtta iş durur.
DENEME, EN_UZUN_BEKLEME = 4, 60
# Bir rehberden okunacak en çok sayfa. Sağlayıcı aynı sayfayı sürekli verirse iş sonsuza kadar sürmez.
SAYFA_SINIRI = 200


class RehberOkunamadi(Exception):
    """Rehberin tamamı okunamadı. Eksik listeyle eşitleme yapılmaz. Yoksa okunmayan kişi silinmiş sanılır."""


class RehberMesgul(Exception):
    """Sağlayıcı yeni istek kabul etmiyor. Yazılmayan kişi sonraki eşitlemede yeniden denenir."""


def _isaret(kod: str) -> str:
    """İşaretin değeri. Örnek: `crm.ornek.com:KSI-0001`.

    Kişi kodları her sitede baştan başlar. Aynı hesap iki siteye bağlanabilir. Site adı olmazsa iki ayrı kişi karışır.
    """
    return f"{frappe.local.site}:{kod}"


def _isaretin_kodu(deger: str | None) -> str | None:
    """İşaretin gösterdiği kişi kodu. Başka sitenin işaretinde `None` döner."""
    on_ek = _isaret("")
    return deger.removeprefix(on_ek) if deger and deger.startswith(on_ek) else None


def _bekleme(basliklar: dict | None, deneme: int) -> int | None:
    """Sağlayıcının istediği bekleme, saniye olarak. Uzunsa ya da kullanıcı ekranda bekliyorsa `None` döner."""
    istenen = next((d for a, d in (basliklar or {}).items() if a.lower() == "retry-after"), None)
    try:
        saniye = max(1, int(float(istenen)))
    except (TypeError, ValueError):
        saniye = 2 ** (deneme + 1)
    ekranda = getattr(frappe.local, "request", None)
    return None if ekranda or saniye > EN_UZUN_BEKLEME else saniye


def _reddedileni_kaydet(tur: str, liste: list[str]) -> None:
    """Sağlayıcının kabul etmediği kişiler tek hata kaydına yazılır. Kayıt kişinin bilgisini değil kimliğini taşır."""
    if liste:
        frappe.log_error(title="Rehber bazı kişileri kabul etmedi", message=f"Tür: {tur}\n\n" + "\n".join(liste[:100]))


def _istek(
    tur: str, kullanici: str, yontem: str, adres: str, govde: dict | None = None, basliklar: dict | None = None, sure: int | None = None
) -> dict:
    onbellek = baglanti.belirtec(tur, kullanici)
    if not onbellek:
        hata = baglanti.BelirtecYok(f"{baglanti.TURLER[tur]['ad']} belirteci yok.")
        hata.sp_kullanici = kullanici
        raise hata
    for deneme in range(DENEME):
        yanit = requests.request(
            yontem,
            adres,
            headers={**onbellek.get_auth_header(), "Content-Type": "application/json", **(basliklar or {})},
            data=json.dumps(govde) if govde is not None else None,
            timeout=sure or baglanti.DIS_ISTEK_SURESI,
        )
        saniye = _bekleme(yanit.headers, deneme) if yanit.status_code == 429 else None
        if saniye is None or deneme == DENEME - 1:
            break
        time.sleep(saniye)
    yanit.raise_for_status()
    return yanit.json() if yanit.content else {}


def _parcala(liste: list, boy: int):
    return (liste[i : i + boy] for i in range(0, len(liste), boy))


def _birlestir(*parcalar) -> str:
    return " ".join(str(p).strip() for p in parcalar if p and str(p).strip())


def _ad_bol(ad: str) -> tuple[str, str]:
    from sales_partner_core.crm.kayitlar import ad_bol

    ilk, soyad = ad_bol(ad)
    return ilk or "", soyad or ""


def _degistir(satirlar: list[dict], alan: str, eski: str | None, yeni: str | None, ek: dict) -> list[dict]:
    """Kişinin bir numarasını ya da adresini değiştirir. Öteki satırlar ve sıra korunur."""
    sonuc, yazildi = [], False
    for satir in satirlar:
        if not yazildi and eski and satir.get(alan) == eski:
            yazildi = True
            if yeni:
                sonuc.append({**satir, alan: yeni})
            continue
        sonuc.append(satir)
    return sonuc if yazildi or not yeni else [{alan: yeni, **ek}, *sonuc]


def _adres_al(veri: dict, *alanlar: str) -> str:
    adres = next((veri[a] for a in alanlar if veri.get(a)), None)
    if not adres:
        # Adres tahmin edilmez. İki ayrı hesap aynı adresle anılırsa eşler karışır.
        raise RehberOkunamadi("Sağlayıcı bağlanan hesabın adresini vermedi.")
    return adres


# --- Google ---------------------------------------------------------------------------------


class GoogleKisiler:
    tur = "google-kisiler"
    # Google yeni açılan kişiyi listesinde birkaç dakika geç gösterebilir.
    gec_gosterir = True

    @staticmethod
    def _ilk(satirlar: list[dict] | None, alan: str, tercih: str | None = None) -> str | None:
        satirlar = [s for s in satirlar or [] if s.get(alan)]
        if not satirlar:
            return None
        secilen = next((s for s in satirlar if tercih and s.get("type") == tercih), None)
        return (secilen or next((s for s in satirlar if (s.get("metadata") or {}).get("primary")), satirlar[0]))[alan]

    def sade(self, ham: dict) -> dict:
        ad = (ham.get("names") or [{}])[0]
        is_ = (ham.get("organizations") or [{}])[0]
        return {
            "kimlik": ham.get("resourceName"),
            "ad": _birlestir(ad.get("givenName"), ad.get("middleName"), ad.get("familyName")) or ad.get("displayName") or None,
            "eposta": self._ilk(ham.get("emailAddresses"), "value"),
            "telefon": self._ilk(ham.get("phoneNumbers"), "value", "mobile"),
            "unvan": is_.get("title") or None,
            "kurum": is_.get("name") or None,
            "crm_kodu": self._crm_kodu(ham),
            "ham": ham,
        }

    @staticmethod
    def _crm_kodu(ham: dict) -> str | None:
        """Bu sitenin işareti. Birleştirilen kişi başka sitenin işaretini de taşıyabilir."""
        kodlar = (_isaretin_kodu(c.get("value")) for c in ham.get("clientData") or [] if c.get("key") == GOOGLE_ISARETI)
        return next((kod for kod in kodlar if kod), None)

    def hesap(self, kullanici: str) -> str:
        """Bağlanan Google hesabının adresi. Okunamazsa hata verir."""
        return _adres_al(_istek(self.tur, kullanici, "GET", GOOGLE_HESABI), "email")

    def isaretliler(self, kullanici: str, kodlar: list[str]) -> dict[str, dict]:
        """Google işareti listeyle birlikte verir. Ayrıca aramak gerekmez."""
        return {}

    def bul(self, kullanici: str, kimlikler: list[str]) -> dict[str, dict]:
        """Google'ın listesi kullanıcının bütün kişilerini taşır. Listede olmayan kişi ayrıca aranmaz."""
        return {}

    def oku(self, kullanici: str) -> list[dict]:
        kisiler, sayfa = [], ""
        for _ in range(SAYFA_SINIRI):
            adres = f"{PEOPLE}/people/me/connections?personFields={GOOGLE_ALANLARI}&sources={GOOGLE_KAYNAGI}&pageSize=1000"
            veri = _istek(self.tur, kullanici, "GET", adres + (f"&pageToken={quote(sayfa, safe='')}" if sayfa else ""))
            kisiler += [self.sade(h) for h in veri.get("connections") or [] if h.get("resourceName")]
            sayfa = veri.get("nextPageToken")
            if not sayfa:
                return kisiler
        raise RehberOkunamadi("Google rehberi bitmeden sayfa sınırı doldu.")

    def _govde(self, ham: dict, eski: dict, alanlar: dict) -> dict:
        """Yalnız değişen alanlar. Google verilen alanın bütün satırlarını değiştirir. Bu yüzden öteki satırlar da gönderilir."""
        govde: dict = {}
        if alanlar.get("ad"):
            ilk, soyad = _ad_bol(alanlar["ad"])
            govde["names"] = [{"givenName": ilk, "familyName": soyad}]
        for alan, google, ek in (("eposta", "emailAddresses", "work"), ("telefon", "phoneNumbers", "mobile")):
            if alan in alanlar:
                govde[google] = _degistir(ham.get(google) or [], "value", eski.get(alan), alanlar[alan], {"type": ek})
        if "unvan" in alanlar or "kurum" in alanlar:
            isler = ham.get("organizations") or []
            ilk_is = dict(isler[0]) if isler else {"type": "work"}
            for alan, google in (("unvan", "title"), ("kurum", "name")):
                if alan in alanlar:
                    ilk_is[google] = alanlar[alan] or ""
            govde["organizations"] = [ilk_is, *isler[1:]]
        return govde

    def _yaz(self, kullanici: str, is_: str, parca: list, govde, reddedilen: list[str], kodlar=(400,)):
        """Parçayı yazar ve `(parça, yanıt)` verir. Google tek kişiyi kabul etmezse bütün parçayı geri çevirir.

        O zaman parça ikiye bölünür. Böylece yalnız kabul edilmeyen kişi dışarıda kalır.
        """
        try:
            yield parca, _istek(self.tur, kullanici, "POST", f"{PEOPLE}/people:{is_}", govde(parca), sure=YAZMA_SURESI)
        except requests.HTTPError as hata:
            if hata.response is None or hata.response.status_code not in kodlar:
                raise
            if len(parca) == 1:
                kimlik = parca[0][0] if isinstance(parca[0], tuple) else parca[0]
                reddedilen.append(f"{kimlik}: {hata.response.status_code} {str(getattr(hata.response, 'text', ''))[:300]}")
                return
            orta = len(parca) // 2
            for yarim in (parca[:orta], parca[orta:]):
                yield from self._yaz(kullanici, is_, yarim, govde, reddedilen, kodlar)

    def ekle(self, kullanici: str, kisiler: dict[str, dict]):
        """`{crm kodu: alanlar}` alır. Her parçadan sonra `{crm kodu: sade kayıt}` verir."""

        def govde(parca):
            acilacak = [
                {**self._govde({}, {}, {a: v for a, v in alanlar.items() if v}), "clientData": [{"key": GOOGLE_ISARETI, "value": _isaret(kod)}]}
                for kod, alanlar in parca
            ]
            return {"contacts": [{"contactPerson": k} for k in acilacak], "readMask": GOOGLE_ALANLARI, "sources": [GOOGLE_KAYNAGI]}

        reddedilen: list[str] = []
        for parca in _parcala(list(kisiler.items()), GOOGLE_TOPLU):
            for _, veri in self._yaz(kullanici, "batchCreateContacts", parca, govde, reddedilen):
                acilan = [self.sade(y["person"]) for y in veri.get("createdPeople") or [] if (y.get("person") or {}).get("resourceName")]
                yield {k["crm_kodu"]: k for k in acilan if k["crm_kodu"]}
        _reddedileni_kaydet(self.tur, reddedilen)

    def _taze_oku(self, kullanici: str, kimlikler: list[str]) -> dict[str, dict]:
        """Yazmadan hemen önce kişileri tek tek kimliğiyle okur. Google'ın listesi birkaç dakika eski olabilir."""
        sonuc = {}
        for parca in _parcala(kimlikler, GOOGLE_TAZE_OKUMA):
            sorgu = urlencode({"resourceNames": parca, "personFields": GOOGLE_ALANLARI, "sources": GOOGLE_KAYNAGI}, doseq=True)
            for y in _istek(self.tur, kullanici, "GET", f"{PEOPLE}/people:batchGet?{sorgu}").get("responses") or []:
                kisi = y.get("person") or {}
                if kisi.get("resourceName"):
                    sonuc[kisi["resourceName"]] = self.sade(kisi)
        return sonuc

    def degistir(self, kullanici: str, degisiklikler: dict[str, tuple[dict, dict]]):
        """`{kimlik: (sade kayıt, yeni alanlar)}` alır. Her parçadan sonra yazılan kayıtları verir."""
        reddedilen: list[str] = []
        for parca in _parcala(list(degisiklikler.items()), GOOGLE_TOPLU):
            taze = self._taze_oku(kullanici, [kimlik for kimlik, _ in parca])
            # Google bir istekteki bütün kişilerde aynı alanları değiştirir. Alanları aynı olan kişiler birlikte gider.
            gruplar: dict[str, list] = {}
            for kimlik, (_, alanlar) in parca:
                if kimlik not in taze:
                    # Kişi bu arada silinmiş ya da birleştirilmiştir. Sonraki eşitleme karar verir.
                    continue
                ham = taze[kimlik]["ham"]
                govde = self._govde(ham, taze[kimlik], alanlar)
                kunye = {"etag": ham.get("etag"), "metadata": {"sources": (ham.get("metadata") or {}).get("sources") or []}}
                gruplar.setdefault(",".join(sorted(govde)), []).append((kimlik, {**kunye, **govde}))
            for maske, kisiler in gruplar.items():

                def istek_govdesi(kisiler, maske=maske):
                    ortak = {"updateMask": maske, "readMask": GOOGLE_ALANLARI, "sources": [GOOGLE_KAYNAGI]}
                    return {"contacts": dict(kisiler), **ortak}

                for _, veri in self._yaz(kullanici, "batchUpdateContacts", kisiler, istek_govdesi, reddedilen):
                    yield {
                        kimlik: self.sade(y["person"])
                        for kimlik, y in (veri.get("updateResult") or {}).items()
                        if (y.get("person") or {}).get("resourceName")
                    }
        _reddedileni_kaydet(self.tur, reddedilen)

    def sil(self, kullanici: str, kimlikler: list[str]):
        reddedilen: list[str] = []
        for parca in _parcala(kimlikler, GOOGLE_SILME):
            for silinen, _ in self._yaz(
                kullanici, "batchDeleteContacts", parca, lambda p: {"resourceNames": p}, reddedilen, kodlar=(400, 404)
            ):
                yield set(silinen)
        _reddedileni_kaydet(self.tur, reddedilen)


# --- Microsoft ------------------------------------------------------------------------------


class MicrosoftKisiler:
    tur = "microsoft-kisiler"
    gec_gosterir = False

    def sade(self, ham: dict) -> dict:
        adresler = [e.get("address") for e in ham.get("emailAddresses") or [] if e.get("address")]
        telefonlar = [ham.get("mobilePhone"), *(ham.get("businessPhones") or []), *(ham.get("homePhones") or [])]
        return {
            "kimlik": ham.get("id"),
            "ad": _birlestir(ham.get("givenName"), ham.get("middleName"), ham.get("surname")) or ham.get("displayName") or None,
            "eposta": adresler[0] if adresler else None,
            "telefon": next((t for t in telefonlar if t), None),
            "unvan": ham.get("jobTitle") or None,
            "kurum": ham.get("companyName") or None,
            "crm_kodu": None,
            "ham": ham,
        }

    def hesap(self, kullanici: str) -> str:
        """Bağlanan Microsoft hesabının adresi. Okunamazsa hata verir."""
        veri = _istek(self.tur, kullanici, "GET", f"{baglanti.GRAPH}/me?$select=mail,userPrincipalName")
        return _adres_al(veri, "mail", "userPrincipalName")

    def isaretliler(self, kullanici: str, kodlar: list[str]) -> dict[str, dict]:
        """CRM'in daha önce açtığı kişiler. Microsoft işareti listede vermez, bu yüzden her kod ayrıca aranır.

        Önceki işin yanıtı kaybolmuş olabilir. Kişi açılmış, eşi yazılmamıştır.
        """

        def yol(kod):
            suzgec = f"singleValueExtendedProperties/Any(ep: ep/id eq '{GRAPH_ISARETI}' and ep/value eq '{_isaret(kod)}')"
            return f"/me/contacts?$select={GRAPH_ALANLARI}&$top=1&$filter={quote(suzgec, safe='')}"

        bulunan = {}
        for sonuc in self._toplu(kullanici, [(kod, "GET", yol(kod), None) for kod in kodlar]):
            bulunan |= {kod: self.sade(govde["value"][0]) for kod, govde in sonuc.items() if govde.get("value")}
        return bulunan

    def bul(self, kullanici: str, kimlikler: list[str]) -> dict[str, dict]:
        """Listede olmayan kişileri kimliğiyle arar.

        `/me/contacts` yalnız ana klasörü verir. Kullanıcı kişiyi başka klasöre taşımış olabilir.
        """
        istekler = [(k, "GET", f"/me/contacts/{quote(k, safe='')}?$select={GRAPH_ALANLARI}", None) for k in kimlikler]
        bulunan = {}
        for sonuc in self._toplu(kullanici, istekler):
            bulunan |= {kimlik: {**self.sade(ham), "kimlik": kimlik} for kimlik, ham in sonuc.items() if ham.get("id")}
        return bulunan

    def oku(self, kullanici: str) -> list[dict]:
        kisiler, adres = [], f"{baglanti.GRAPH}/me/contacts?$top=500&$select={GRAPH_ALANLARI}"
        for _ in range(SAYFA_SINIRI):
            veri = _istek(self.tur, kullanici, "GET", adres, basliklar=GRAPH_BASLIGI)
            kisiler += [self.sade(h) for h in veri.get("value") or [] if h.get("id")]
            adres = veri.get("@odata.nextLink")
            if not adres:
                return kisiler
            if not adres.startswith(f"{baglanti.GRAPH}/"):
                # Belirteç yalnız Microsoft Graph adresine gider.
                raise RehberOkunamadi("Sonraki sayfanın adresi Microsoft Graph adresi değil.")
        raise RehberOkunamadi("Microsoft rehberi bitmeden sayfa sınırı doldu.")

    def _govde(self, ham: dict, eski: dict, alanlar: dict) -> dict:
        govde: dict = {}
        if alanlar.get("ad"):
            ilk, soyad = _ad_bol(alanlar["ad"])
            govde |= {"givenName": ilk, "middleName": None, "surname": soyad or None, "displayName": alanlar["ad"]}
        if "eposta" in alanlar:
            govde["emailAddresses"] = _degistir(
                ham.get("emailAddresses") or [], "address", eski.get("eposta"), alanlar["eposta"], {"name": alanlar.get("ad") or eski.get("ad") or ""}
            )
        if "telefon" in alanlar:
            # Numara rehberde hangi alandaysa o alanda değişir.
            yer = next((a for a in ("businessPhones", "homePhones") if not ham.get("mobilePhone") and eski.get("telefon") in (ham.get(a) or [])), None)
            if yer:
                govde[yer] = [t for t in (alanlar["telefon"] if t == eski["telefon"] else t for t in ham[yer]) if t]
            else:
                govde["mobilePhone"] = alanlar["telefon"]
        if "unvan" in alanlar:
            govde["jobTitle"] = alanlar["unvan"]
        if "kurum" in alanlar:
            govde["companyName"] = alanlar["kurum"]
        return govde

    def _toplu(self, kullanici: str, istekler: list[tuple[str, str, str, dict | None]]):
        """`(anahtar, yöntem, yol, gövde)` istekleri. Her parçadan sonra başarılı yanıtları verir.

        Tek isteğin hatası öteki istekleri durdurmaz. Microsoft "çok istek geldi" derse yalnız o istekler yeniden gider.
        Her turda en az bir istek geçiyorsa iş ilerliyordur ve sürer. Yalnız boş geçen turlar sayılır.
        """
        reddedilen: list[str] = []
        try:
            for parca in _parcala(istekler, GRAPH_TOPLU):
                bos_tur = 0
                while parca:
                    onceki = len(parca)
                    sonuc, parca, saniye = self._gonder(kullanici, parca, bos_tur, reddedilen)
                    if sonuc:
                        yield sonuc
                    bos_tur = 0 if len(parca) < onceki else bos_tur + 1
                    if parca and (saniye is None or bos_tur >= DENEME):
                        raise RehberMesgul("Microsoft yeni istek kabul etmiyor.")
                    if parca:
                        time.sleep(saniye)
        finally:
            _reddedileni_kaydet(self.tur, reddedilen)

    def _gonder(self, kullanici: str, parca: list, deneme: int, reddedilen: list[str]) -> tuple[dict, list, int | None]:
        """Parçayı gönderir. Başarılı yanıtları, yeniden gidecek istekleri ve bekleme süresini döner."""
        govde = {
            "requests": [
                {
                    "id": str(sira),
                    "method": yontem,
                    "url": yol,
                    "headers": {"Content-Type": "application/json", **GRAPH_BASLIGI},
                    **({"body": icerik} if icerik is not None else {}),
                }
                for sira, (_, yontem, yol, icerik) in enumerate(parca)
            ]
        }
        veri = _istek(self.tur, kullanici, "POST", f"{baglanti.GRAPH}/$batch", govde, sure=YAZMA_SURESI)
        yanitlar = {y.get("id"): y for y in veri.get("responses") or []}
        sonuc, yeniden, sureler = {}, [], []
        for sira, istek in enumerate(parca):
            anahtar, yontem = istek[:2]
            y = yanitlar.get(str(sira)) or {}
            kod = int(y.get("status") or 0)
            if 200 <= kod < 300 or (yontem == "DELETE" and kod == 404):
                sonuc[anahtar] = y.get("body") or {}
            elif kod in (429, 503) or (yontem == "GET" and (kod == 0 or kod >= 500)):
                # Okuma hatası "kişi yok" demek değildir. Yazmada sonuç belirsizdir, o istek yeniden gitmez.
                yeniden.append(istek)
                sureler.append(_bekleme(y.get("headers"), deneme))
            elif kod == 401:
                hata = baglanti.BelirtecYok("Microsoft belirteci geri çevirdi.")
                hata.sp_kullanici = kullanici
                raise hata
            elif kod != 404:
                # 404: kişi bu arada silinmiştir. Sonraki eşitleme karar verir.
                reddedilen.append(f"{anahtar}: {kod} {str(((y.get('body') or {}).get('error') or {}).get('message') or '')[:300]}")
        return sonuc, yeniden, None if None in sureler else max(sureler, default=None)

    def ekle(self, kullanici: str, kisiler: dict[str, dict]):
        istekler = [
            (kod, "POST", "/me/contacts", {**self._govde({}, {}, alanlar), "singleValueExtendedProperties": [{"id": GRAPH_ISARETI, "value": _isaret(kod)}]})
            for kod, alanlar in kisiler.items()
        ]
        for sonuc in self._toplu(kullanici, istekler):
            yield {kod: {**self.sade(ham), "crm_kodu": kod} for kod, ham in sonuc.items() if ham.get("id")}

    def degistir(self, kullanici: str, degisiklikler: dict[str, tuple[dict, dict]]):
        istekler = [
            (kimlik, "PATCH", f"/me/contacts/{quote(kimlik, safe='')}", self._govde(eski["ham"], eski, alanlar))
            for kimlik, (eski, alanlar) in degisiklikler.items()
        ]
        for sonuc in self._toplu(kullanici, istekler):
            yield {kimlik: self.sade(ham) for kimlik, ham in sonuc.items() if ham.get("id")}

    def sil(self, kullanici: str, kimlikler: list[str]):
        istekler = [(k, "DELETE", f"/me/contacts/{quote(k, safe='')}", None) for k in kimlikler]
        for sonuc in self._toplu(kullanici, istekler):
            yield set(sonuc)


SAGLAYICILAR = {s.tur: s for s in (GoogleKisiler(), MicrosoftKisiler())}
