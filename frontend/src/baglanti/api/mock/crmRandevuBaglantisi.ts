/**
 * Adayın randevusu: boş saatler, bağlantı oluşturma ve iptal.
 *
 * Örnek API sunucu gibi davranır. Geçerli bağlantı varsa aynı bağlantıyı döner.
 * Temsilcinin gördüğü boş saatler ve bekleyen randevu da buradan okunur.
 * Müşterinin sayfasını sunucu çizer. Bu yüzden örnek API o sayfayı açmaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import { adayGruplari, crmDeposu, denetimYaz, ortakAdi, yazanBaglami } from './crm';
import { bosSaatler, saatGectiMi } from './crmRandevuSaatleri';
import { baglantiCumlesi, siteAdresi } from './crmTeklif';
import { belirtecUret, gunEkle, VARSAYILAN_GUN } from './crmTeklifBaglantisi';
import type { AdayKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, bosYanit, gorebilir, hata, HATALAR, yanit } from './yardimci';

type Baglanti = ReturnType<typeof crmDeposu>['randevuBaglantilari'][number];

const gecerliBaglanti = (kod: string) =>
  crmDeposu().randevuBaglantilari.find((k) => k.aday_kodu === kod && k.bitis_tarihi >= meta.bugun);

const baglantiYaniti = (kayit: Baglanti): Sema<'CrmRandevuBaglantisi'> => ({
  adres: `${siteAdresi()}/randevu/${kayit.belirtec}`,
  bitis_tarihi: kayit.bitis_tarihi,
  cumle: baglantiCumlesi(kayit.bitis_tarihi),
});

/** Kapanan, fırsata dönüşen ve demosu ya da kurulumu biten adayın randevusu olmaz. */
function randevuVerilebilir(a: AdayKaydi): boolean {
  const g = adayGruplari(a);
  return !(
    a.durum === 'kayip' ||
    a.durum === 'donustu' ||
    g.arama === 'aramayin' ||
    g.adim === 'abonelik' ||
    ['liste-bekleniyor', 'urun-yukleniyor'].includes(g.tanisma ?? '')
  );
}

/** Adayın çalışan bağlantısı. Yeni bağlantı oluşturmaz. Kayda yazamayan kullanıcı bağlantıyı almaz. */
export function calisanBaglanti(a: AdayKaydi): Sema<'CrmRandevuBaglantisi'> | null {
  if (!randevuVerilebilir(a) || yazanBaglami() instanceof HttpResponse) return null;
  const kayit = gecerliBaglanti(a.kod);
  return kayit ? baglantiYaniti(kayit) : null;
}

export const crmRandevuBaglantisiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/adaylar/:kod/randevu`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    const verilebilir = randevuVerilebilir(a);
    const r =
      verilebilir && adayGruplari(a).tanisma === 'planlandi'
        ? depo.randevular.find(
            (x) => x.aday_kodu === a.kod && !x.tur && !saatGectiMi(x.tarih, x.saat),
          )
        : undefined;
    return yanit({
      verilebilir,
      baglanti: calisanBaglanti(a),
      randevu: r
        ? {
            tarih: r.tarih,
            saat: r.saat,
            cumle: `Randevu ${haftaGunluTarih(r.tarih)} günü saat ${r.saat} için alındı.`,
          }
        : null,
    } satisfies Sema<'CrmRandevuBilgisi'>);
  }),

  http.get(`${API}/crm/adaylar/:kod/bos-saatler`, ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    const tarih = new URL(request.url).searchParams.get('tarih') ?? '';
    if (Number.isNaN(Date.parse(`${tarih}T00:00:00Z`)) || gunEkle(tarih, 0) !== tarih) {
      return hata(400, 'alan-gecersiz', 'Gün takvimde yok. Günü düzeltin.');
    }
    if (tarih < meta.bugun) return hata(400, 'alan-gecersiz', 'Gün bugünden önce olamaz.');
    const saatler = bosSaatler(depo.randevular, a, tarih);
    let cumle = `Bu saatlerde ${ortakAdi(a.sahip_kodu)} adlı satış temsilcisi boş.`;
    if (!saatler.length) cumle = 'Bu günde boş saat yok. Başka bir gün seçin.';
    else if (!b.personel && b.ortakKodu === a.sahip_kodu) cumle = 'Bu saatlerde takviminiz boş.';
    return yanit({ tarih, saatler, cumle } satisfies Sema<'CrmBosSaatler'>);
  }),

  http.post(`${API}/crm/adaylar/:kod/randevu-baglantisi`, ({ params }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    if (!randevuVerilebilir(a)) {
      return hata(
        409,
        'randevu-verilemez',
        'Bu aday için randevu alınamaz. Önce adayın durumunu değiştirin.',
      );
    }
    let kayit = gecerliBaglanti(a.kod);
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
    return yanit(baglantiYaniti(kayit));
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
