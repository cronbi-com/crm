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
  MUSTERI_TEKLIF_ONAYI,
  sonrakiKod,
  sonrakiSurum,
  firsatYazanBaglami,
} from './crm';
import { baglantiyiAl, iziUyuyorMu } from './crmBaglantiKaydi';
import { baglantiBelgesi, para } from './crmEposta';
import {
  baglantiCumlesi,
  baglantiSatiri,
  fiyatsizPaketler,
  gecerliBaglanti,
  gorunenFirsat,
  paketiDogrula,
  secilenPaket,
  secimCumlesi,
  teklifHesabi,
} from './crmTeklif';
import type { TeklifBaglantisiKaydi, TeklifKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, bosYanit, hata, HATALAR, yanit } from './yardimci';

const GECERSIZ = () =>
  hata(
    404,
    'baglanti-gecersiz',
    'Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.',
  );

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

const HAZIR_DEGIL = () =>
  hata(
    409,
    'teklif-hazir-degil',
    'Bu teklif henüz hazır değil. Teklifi gönderen kişiye haber verin.',
  );

/** Belgedeki koşullar. İlk madde teklifin son günüdür. Onay adımı ile belge aynı koşulu gösterir. */
function belgedekiKosullar(belge: string): string[] {
  const listeler = [...belge.matchAll(/<ul class="m"[^>]*>(.*?)<\/ul>/gs)].map((l) => l[1] ?? '');
  return [...listeler.join('').matchAll(/<li>(.*?)<\/li>/gs)].map((madde) =>
    (madde[1] ?? '')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&amp;', '&'),
  );
}

const ONAY_DURUMU = {
  taslak: 'bekliyor',
  gonderildi: 'bekliyor',
  kabul: 'onaylandi',
  red: 'kapali',
} as const;

/** Tutarı 0 olan paket açılmaz. Belgesi canlı teklifle uyuşmayan bağlantı da açılmaz. */
const musteriyeHazirDegil = (kayit: TeklifBaglantisiKaydi, teklif: TeklifKaydi): boolean =>
  ONAY_DURUMU[teklif.durum] === 'bekliyor' &&
  (fiyatsizPaketler(teklif).length > 0 || !iziUyuyorMu(teklif, kayit.teklif_izi));

const KAPANDI = 'Bu teklif kapandı. Teklifi gönderen kişiden yeni teklif isteyin.';

/** Müşterinin onayladığı şey: tek toplam ya da paketlerden biri. */
function tutarCumlesi(teklif: TeklifKaydi): string {
  const hesap = teklifHesabi(teklif);
  if (hesap.sunum !== 'secenek') {
    return `Teklifin KDV dahil toplamı ${para(hesap.genel_toplam ?? 0, hesap.para_birimi)}.`;
  }
  const secilen = secilenPaket(teklif);
  if (secilen) return `Seçilen paket: ${secilen.urun_adi}. Fiyatı ${secilen.fiyat_metni}.`;
  const sayi = `Bu teklifte ${hesap.kalemler.length} paket var.`;
  return ONAY_DURUMU[teklif.durum] === 'bekliyor' ? `${sayi} Birini seçin.` : sayi;
}

function acikYanit(kayit: TeklifBaglantisiKaydi, teklif: TeklifKaydi): Sema<'CrmAcikTeklif'> {
  const hesap = teklifHesabi(teklif);
  const durum = ONAY_DURUMU[teklif.durum];
  // Kabul edilen teklifte müşteri sabitlenen belgeyi okur.
  const belge = (teklif.durum === 'kabul' ? teklif.kabul_belgesi : null) ?? kayit.belge_html;
  const cumleler = {
    bekliyor: 'Onayınız teklifi hazırlayan ekibe iletilir. Bu onay ödeme değildir.',
    onaylandi: kayit.onay_gunu
      ? `Bu teklifi ${haftaGunluTarih(kayit.onay_gunu)} günü onayladınız.`
      : teklif.kabul_tarihi
        ? `Bu teklif ${haftaGunluTarih(teklif.kabul_tarihi)} günü onaylandı.`
        : 'Bu teklif onaylandı.',
    kapali: KAPANDI,
  };
  return {
    belge_html: belge,
    cumle: baglantiCumlesi(kayit.bitis_tarihi),
    onay: {
      durum,
      cumle: cumleler[durum],
      toplam_cumlesi: tutarCumlesi(teklif),
      paketler:
        hesap.sunum === 'secenek'
          ? hesap.kalemler.map((k) => ({
              sira: k.sira ?? 0,
              ad: k.urun_adi,
              fiyat_metni: k.fiyat_metni ?? '',
              notlar: k.notlar ?? [],
              ozellikler: k.ozellikler,
            }))
          : [],
      secilen_paket: teklif.secilen_paket ?? null,
      kosullar: belgedekiKosullar(belge),
      belge_surumu: belgeSurumu(belge),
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
    const kayit = baglantiyiAl(b, teklif, () => baglantiBelgesi(b, teklif, firsat));
    return kayit instanceof Response ? kayit : yanit(baglantiSatiri(kayit));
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
    if (musteriyeHazirDegil(kayit, teklif)) return HAZIR_DEGIL();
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
    if (musteriyeHazirDegil(kayit, teklif)) return HAZIR_DEGIL();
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
    const paket = paketiDogrula(
      teklif,
      typeof govde === 'object' && govde !== null && 'paket' in govde ? govde.paket : null,
    );
    if (paket instanceof Response) return paket;
    teklif.durum = 'kabul';
    teklif.secilen_paket = paket;
    teklif.surum = sonrakiSurum(teklif.surum);
    kayit.onay_gunu = meta.bugun;
    teklif.kabul_belgesi = kayit.belge_html;
    teklif.kabul_tarihi = meta.bugun;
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
        ...(paket ? { ozet: secimCumlesi(teklif).trim() } : {}),
      });
    }
    const is = `${teklif.kod} numaralı teklifi web sayfasından onayladı.${secimCumlesi(teklif)}`;
    denetimSatiriYaz({ kimlik: 'musteri', ad: 'Müşteri' }, 'kayit-degisikligi', is, {
      kod: teklif.kod,
      ad: `${teklif.kod} numaralı teklif`,
    });
    sorumluyaBildir(teklif, `Müşteri ${is}`);
    return yanit(acikYanit(kayit, teklif));
  }),
];
