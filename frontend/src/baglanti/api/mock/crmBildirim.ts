/**
 * CRM bildirimleri: uygulama içi bildirim ve görev hatırlatması.
 *
 * Örnek API sunucu gibi davranır:
 * - Kullanıcı yalnız kendi bildirimlerini görür. Başkasının bildirimi 404 döner.
 * - Günü gelen ve geçen açık görev, kaydın sorumlusuna hatırlatılır.
 * - Öteki bildirimleri olayın işleyicisi yazar: aday atama, teklif sonucu ve dosya ekleme.
 * - E-posta ve anlık bildirim gönderilmez. Bildirim yalnız bu ekranda görünür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, hatirlatmalariUret, kayitBul, kullaniciKimligi } from './crm';
import type { BildirimKaydi } from './crmYonetimVeri';
import type { Sema } from './tipler';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';

function bildirimSatiri(x: BildirimKaydi): Sema<'CrmBildirim'> {
  return {
    kod: x.kod,
    tur: x.tur,
    cumle: x.cumle,
    kayit_turu: x.kayit_turu,
    kayit_kodu: x.kayit_kodu,
    kayit_adi:
      x.kayit_turu === 'teklif'
        ? `${x.kayit_kodu} numaralı teklif`
        : x.kayit_turu === 'talep'
          ? (crmDeposu().talepler.find((t) => t.kod === x.kayit_kodu)?.konu ?? x.kayit_kodu)
          : (kayitBul(x.kayit_turu, x.kayit_kodu)?.ad ?? x.kayit_kodu),
    tarih: x.tarih,
    okundu: x.okundu,
  };
}

/** Kullanıcının bildirimleri. Yeni bildirim önce gelir. */
function listeYaniti(b: Baglam): Sema<'CrmBildirimListesi'> {
  hatirlatmalariUret();
  const alici = kullaniciKimligi(b);
  const benim = crmDeposu()
    .bildirimler.filter((x) => x.alici === alici)
    .sort((x, y) => y.tarih.localeCompare(x.tarih) || y.kod.localeCompare(x.kod));
  const okunmamis = benim.filter((x) => !x.okundu);
  return {
    okunmamis: okunmamis.map(bildirimSatiri),
    okunmus: benim.filter((x) => x.okundu).map(bildirimSatiri),
    okunmamis_sayisi: okunmamis.length,
    cumle:
      okunmamis.length === 0
        ? 'Okunmamış bildiriminiz yok.'
        : `${okunmamis.length} okunmamış bildiriminiz var.`,
  };
}

/** Menünün gösterdiği sayı. Liste gövdesi dönmez. */
function sayiYaniti(b: Baglam): Sema<'CrmBildirimSayisi'> {
  const { okunmamis_sayisi, cumle } = listeYaniti(b);
  return { okunmamis_sayisi, cumle };
}

export const crmBildirimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/bildirimler/sayi`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(sayiYaniti(b));
  }),

  http.get(`${API}/crm/bildirimler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(listeYaniti(b));
  }),

  http.post(`${API}/crm/bildirimler/okundu`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    hatirlatmalariUret();
    const alici = kullaniciKimligi(b);
    for (const x of crmDeposu().bildirimler) if (x.alici === alici) x.okundu = true;
    return yanit(listeYaniti(b));
  }),

  http.patch(`${API}/crm/bildirimler/:kod`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const alici = kullaniciKimligi(b);
    const bildirim = crmDeposu().bildirimler.find(
      (x) => x.kod === String(params.kod) && x.alici === alici,
    );
    if (!bildirim) return HATALAR.kayitYok();
    const govde: unknown = await request.json().catch(() => null);
    const okundu =
      typeof govde === 'object' && govde !== null
        ? (govde as Record<string, unknown>).okundu
        : undefined;
    if (typeof okundu !== 'boolean') {
      return hata(400, 'alan-eksik', 'Bildirimin okunup okunmadığını gönderin.');
    }
    bildirim.okundu = okundu;
    return yanit(bildirimSatiri(bildirim));
  }),
];
