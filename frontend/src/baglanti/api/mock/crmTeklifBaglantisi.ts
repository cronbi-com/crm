/**
 * Teklifin web bağlantısı: oluşturma, iptal ve oturumsuz okuma.
 *
 * Örnek API sunucu gibi davranır:
 * - Bağlantıyı kayda yazabilen ve teklifi görebilen kullanıcı oluşturur ve iptal eder.
 * - Belirteç rastgeledir ve tahmin edilemez. Adreste kişi, kurum ya da teklif bilgisi yoktur.
 * - Açık uç oturum istemez. Belgeyi, geçerlilik cümlesini ve onay bilgisini döner.
 * - Müşteri teklifi bir kez onaylar. Sayfanın ilk açılması ve onay sorumluya bildirilir.
 * - Bilinmeyen, süresi dolan ve iptal edilen bağlantı aynı 404 yanıtını alır.
 *
 * Belge, bağlantı oluşturulurken hazırlanır. Belgeyi hazırlayan kişi bağlantıyı oluşturan kullanıcıdır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import {
  bildirimYaz,
  crmDeposu,
  denetimSatiriYaz,
  denetimYaz,
  kurumBul,
  MUSTERI_TEKLIF_ONAYI,
  sonrakiKod,
  sonrakiSurum,
  firsatYazanBaglami,
} from './crm';
import { para, teklifBelgesiniKur } from './crmEposta';
import {
  baglantiCumlesi,
  baglantiSatiri,
  gecerliBaglanti,
  gorunenFirsat,
  hesapla,
} from './crmTeklif';
import type { FirsatKaydi, TeklifBaglantisiKaydi, TeklifKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, bosYanit, hata, HATALAR, yanit, type Baglam } from './yardimci';

/** Geçerlilik günü olmayan teklifin bağlantısı bu kadar gün çalışır. */
export const VARSAYILAN_GUN = 30;

const GECERSIZ = () =>
  hata(
    404,
    'baglanti-gecersiz',
    'Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.',
  );

export function gunEkle(iso: string, gun: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + gun * 86_400_000).toISOString().slice(0, 10);
}

/** 24 rastgele bayttan 32 karakterlik adres güvenli belirteç üretir. */
export function belirtecUret(): string {
  const baytlar = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...baytlar))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Müşterinin göreceği belge. Alıcı fırsatın kişisidir. */
export function baglantiBelgesi(b: Baglam, teklif: TeklifKaydi, firsat: FirsatKaydi): string {
  const kisi = crmDeposu().kisiler.find((k) => k.kod === firsat.kisi_kodu);
  return teklifBelgesiniKur(b, teklif, {
    ad: kisi?.ad ?? '',
    firma: kurumBul(firsat.kurum_kodu)?.ad ?? '',
  });
}

export function baglantiBitisi(teklif: TeklifKaydi): string {
  return teklif.gecerlilik_tarihi ?? gunEkle(meta.bugun, VARSAYILAN_GUN);
}

/** Belgenin kısa özeti. Müşterinin onayı bu değerle gelir. */
function belgeSurumu(belge: string): string {
  let ozet = 5381;
  for (const harf of belge) ozet = (ozet * 33 + (harf.codePointAt(0) ?? 0)) % 4_294_967_296;
  return ozet.toString(16);
}

function acikBaglanti(belirtec: string): TeklifBaglantisiKaydi | null {
  const kayit = crmDeposu().teklifBaglantilari.find((k) => k.belirtec === belirtec);
  return kayit && !kayit.iptal && kayit.bitis_tarihi >= meta.bugun ? kayit : null;
}

const ONAY_DURUMU = {
  taslak: 'bekliyor',
  gonderildi: 'bekliyor',
  kabul: 'onaylandi',
  red: 'kapali',
} as const;

const KAPANDI = 'Bu teklif kapandı. Teklifi gönderen kişiden yeni teklif isteyin.';

function acikYanit(kayit: TeklifBaglantisiKaydi, teklif: TeklifKaydi): Sema<'CrmAcikTeklif'> {
  const hesap = hesapla(teklif.kalemler, teklif.para_birimi);
  const durum = ONAY_DURUMU[teklif.durum];
  const cumleler = {
    bekliyor: 'Onayınız teklifi hazırlayan ekibe iletilir. Bu onay ödeme değildir.',
    onaylandi: kayit.onay_gunu
      ? `Bu teklifi ${haftaGunluTarih(kayit.onay_gunu)} günü onayladınız.`
      : 'Bu teklif onaylandı.',
    kapali: KAPANDI,
  };
  return {
    belge_html: kayit.belge_html,
    cumle: baglantiCumlesi(kayit.bitis_tarihi),
    onay: {
      durum,
      cumle: cumleler[durum],
      toplam_cumlesi: `Teklifin KDV dahil toplamı ${para(hesap.genel_toplam, hesap.para_birimi)}.`,
      belge_surumu: belgeSurumu(kayit.belge_html),
    },
  };
}

/** Müşterinin yaptığı işi fırsatın sorumlusuna bildirir. */
function sorumluyaBildir(teklif: TeklifKaydi, cumle: string): void {
  const firsat = crmDeposu().firsatlar.find((f) => f.kod === teklif.firsat_kodu);
  if (!firsat) return;
  bildirimYaz(firsat.sahip_kodu, {
    tur: 'teklif',
    cumle,
    kayit_turu: 'teklif',
    kayit_kodu: teklif.kod,
  });
}

export const crmTeklifBaglantisiIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/teklifler/:kod/baglanti`, ({ params }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const teklif = depo.teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    const onceki = gecerliBaglanti(teklif.kod);
    if (onceki) return yanit(baglantiSatiri(onceki));
    if (teklif.gecerlilik_tarihi !== null && teklif.gecerlilik_tarihi < meta.bugun) {
      return hata(
        409,
        'teklif-suresi-doldu',
        'Teklifin geçerlilik günü geçti. Bu teklif için bağlantı oluşturulamaz.',
      );
    }
    const yeni = {
      belirtec: belirtecUret(),
      teklif_kodu: teklif.kod,
      olusturma_tarihi: meta.bugun,
      bitis_tarihi: baglantiBitisi(teklif),
      iptal: false,
      belge_html: baglantiBelgesi(b, teklif, firsat),
    };
    depo.teklifBaglantilari.push(yeni);
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklif için web bağlantısı oluşturdu.`,
      {
        kod: teklif.kod,
        ad: `${teklif.kod} numaralı teklif`,
      },
    );
    return yanit(baglantiSatiri(yeni));
  }),

  http.delete(`${API}/crm/teklifler/:kod/baglanti`, ({ params }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    const baglanti = teklif && firsat ? gecerliBaglanti(teklif.kod) : undefined;
    if (!teklif || !baglanti) return HATALAR.kayitYok();
    baglanti.iptal = true;
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklifin web bağlantısını iptal etti.`,
      {
        kod: teklif.kod,
        ad: `${teklif.kod} numaralı teklif`,
      },
    );
    return bosYanit();
  }),

  // Açık uçlar: oturum denetlenmez. Örnek sitede sayfayı açan herkes müşteri sayılır.
  http.get(`${API}/teklif-baglantisi/:belirtec`, ({ params }) => {
    const kayit = acikBaglanti(String(params.belirtec));
    const teklif = crmDeposu().teklifler.find((t) => t.kod === kayit?.teklif_kodu);
    if (!kayit || !teklif) return GECERSIZ();
    if (!kayit.ilk_acilma) {
      kayit.ilk_acilma = meta.bugun;
      sorumluyaBildir(teklif, `Müşteri ${teklif.kod} numaralı teklifin sayfasını ilk kez açtı.`);
    }
    return yanit(acikYanit(kayit, teklif));
  }),

  http.post(`${API}/teklif-baglantisi/:belirtec/onay`, async ({ params, request }) => {
    const kayit = acikBaglanti(String(params.belirtec));
    const depo = crmDeposu();
    const teklif = depo.teklifler.find((t) => t.kod === kayit?.teklif_kodu);
    if (!kayit || !teklif) return GECERSIZ();
    if (teklif.durum === 'red') return hata(409, 'teklif-kapandi', KAPANDI);
    // İkinci onay aynı yanıtı alır. Yeni kayıt ve bildirim yazmaz.
    if (teklif.durum === 'kabul') return yanit(acikYanit(kayit, teklif));
    const govde: unknown = await request.json().catch(() => null);
    const gelen =
      typeof govde === 'object' && govde !== null && 'belge_surumu' in govde
        ? govde.belge_surumu
        : null;
    if (gelen !== belgeSurumu(kayit.belge_html)) {
      return hata(
        409,
        'teklif-degisti',
        'Teklif değişti. Yeni teklifi okuyun ve yeniden onaylayın.',
      );
    }
    teklif.durum = 'kabul';
    teklif.surum = sonrakiSurum(teklif.surum);
    kayit.onay_gunu = meta.bugun;
    const firsat = depo.firsatlar.find((f) => f.kod === teklif.firsat_kodu);
    if (firsat) {
      depo.hareketler.push({
        kod: sonrakiKod(
          'HRK',
          depo.hareketler.map((h) => h.kod),
        ),
        kayit_turu: 'firsat',
        kayit_kodu: firsat.kod,
        yapan_kodu: firsat.sahip_kodu,
        tarih: meta.bugun,
        tur: 'teklif',
        ek: MUSTERI_TEKLIF_ONAYI,
      });
    }
    const is = `${teklif.kod} numaralı teklifi web sayfasından onayladı.`;
    denetimSatiriYaz({ kimlik: 'musteri', ad: 'Müşteri' }, 'kayit-degisikligi', is, {
      kod: teklif.kod,
      ad: `${teklif.kod} numaralı teklif`,
    });
    sorumluyaBildir(teklif, `Müşteri ${is}`);
    return yanit(acikYanit(kayit, teklif));
  }),
];
