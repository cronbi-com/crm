/**
 * Adayın randevu bağlantısı: oluşturma ve iptal.
 *
 * Örnek API sunucu gibi davranır. Geçerli bağlantı varsa aynı bağlantıyı döner.
 * Müşterinin sayfasını sunucu çizer. Bu yüzden örnek API o sayfayı açmaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { adayGruplari, crmDeposu, denetimYaz, yazanBaglami } from './crm';
import { baglantiCumlesi, siteAdresi } from './crmTeklif';
import { belirtecUret, gunEkle, VARSAYILAN_GUN } from './crmTeklifBaglantisi';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, bosYanit, gorebilir, hata, HATALAR, yanit } from './yardimci';

export const crmRandevuBaglantisiIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/adaylar/:kod/randevu-baglantisi`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    const g = adayGruplari(a);
    if (
      a.durum === 'kayip' ||
      a.durum === 'donustu' ||
      g.arama === 'aramayin' ||
      g.adim === 'abonelik' ||
      ['liste-bekleniyor', 'urun-yukleniyor'].includes(g.tanisma ?? '')
    ) {
      return hata(
        409,
        'randevu-verilemez',
        'Bu aday için randevu alınamaz. Önce adayın durumunu değiştirin.',
      );
    }
    let kayit = depo.randevuBaglantilari.find(
      (k) => k.aday_kodu === a.kod && k.bitis_tarihi >= meta.bugun,
    );
    if (!kayit) {
      kayit = {
        belirtec: belirtecUret(),
        aday_kodu: a.kod,
        bitis_tarihi: gunEkle(meta.bugun, VARSAYILAN_GUN),
      };
      depo.randevuBaglantilari.push(kayit);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${a.ad}” adlı aday için randevu bağlantısı oluşturdu.`,
        a,
      );
    }
    return yanit({
      adres: `${siteAdresi()}/randevu/${kayit.belirtec}`,
      bitis_tarihi: kayit.bitis_tarihi,
      cumle: baglantiCumlesi(kayit.bitis_tarihi),
    } satisfies Sema<'CrmRandevuBaglantisi'>);
  }),

  http.delete(`${API}/crm/adaylar/:kod/randevu-baglantisi`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    const kalan = depo.randevuBaglantilari.filter((k) => k.aday_kodu !== a.kod);
    if (kalan.length < depo.randevuBaglantilari.length) {
      depo.randevuBaglantilari = kalan;
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${a.ad}” adlı adayın randevu bağlantısını iptal etti.`,
        a,
      );
    }
    return bosYanit();
  }),
];
