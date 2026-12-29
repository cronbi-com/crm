"""E-postadaki resmi HTML'in içinden çıkarır ve e-postanın ek parçası yapar (CID).

Şablonlar resmi HTML'in içine yazar (`data:`), çünkü ekrandaki önizleme CID resmini gösteremez.
E-posta böyle gönderilmez: Outlook uyarı verir, Gmail ve SOGo resmi göstermez. 29 Aralık 2026 Salı günü denendi.
Kuyruk yolunda `eposta_kabugu.kuyruga_girerken`, Mailgun yolunda `eposta.mailgun_ile_gonder` bu dosyayı kullanır.
"""

import base64
import binascii
import hashlib
import re
from email.message import Message
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart

RESIM = re.compile(r"""src=(["'])data:image/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=\s]+)\1""")
# Frappe düz metni HTML'den üretir ve resmi `![ad](adres)` diye yazar.
METINDEKI_RESIM = re.compile(r"!\[([^\]]*)\]\(data:image/[^)]*\)")


def resimleri_ayir(html: str) -> tuple[str, dict[str, bytes]]:
    """`cid:` adresli HTML ve resimler. Anahtar hem CID hem dosya adıdır. Mailgun resmi dosya adıyla bulur."""
    resimler = {}

    def ayir(bulunan):
        try:
            veri = base64.b64decode(bulunan[3])
        except binascii.Error:
            return bulunan[0]
        ad = f"{hashlib.sha256(veri).hexdigest()[:20]}.{bulunan[2].replace('jpg', 'jpeg')}"
        resimler[ad] = veri
        return f'src="cid:{ad}"'

    return RESIM.sub(ayir, html), resimler


def resimleri_ekle(ileti: Message, icerik_yaz) -> bool:
    """Hazır iletideki resimleri HTML'in yanına parça olarak koyar. İleti değiştiyse `True` döner."""
    degisti = False
    for kap in [p for p in [ileti, *ileti.walk()] if p.is_multipart()]:
        for sira, bolum in enumerate(kap.get_payload()):
            if bolum.get_content_disposition() == "attachment":
                continue
            if bolum.get_content_type() == "text/plain":
                eski = bolum.get_content()
                yeni = METINDEKI_RESIM.sub(r"\1", eski)
                if yeni != eski:
                    icerik_yaz(bolum, yeni, "plain")
                    degisti = True
            elif bolum.get_content_type() == "text/html":
                html, resimler = resimleri_ayir(bolum.get_content())
                if not resimler:
                    continue
                icerik_yaz(bolum, html, "html")
                degisti = True
                iliskili = kap
                if kap.get_content_type() != "multipart/related":
                    iliskili = MIMEMultipart("related", type="text/html", policy=ileti.policy)
                    iliskili.attach(bolum)
                    kap.get_payload()[sira] = iliskili
                for ad, veri in resimler.items():
                    resim = MIMEImage(veri, _subtype=ad.rsplit(".", 1)[1], policy=ileti.policy)
                    resim.add_header("Content-Disposition", "inline", filename=ad)
                    resim.add_header("Content-ID", f"<{ad}>")
                    iliskili.attach(resim)
    return degisti
