/**
 * Kayıtlı teklifin iki işi: taslağı düzenlemek ve kabul edilen teklifi fırsata işlemek.
 *
 * Yalnız taslak düzenlenir. Kabul edilen teklif fırsatı kendiliğinden değiştirmez.
 * Kullanıcı isteyince fırsatın tutarı ve aşaması birlikte yazılır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { kurussuzTutarMetni } from './bicim';
import {
  acikMi,
  crmDeposu,
  denetimYaz,
  formAlanlari,
  hareketEkle,
  sonrakiSurum,
  SURUM_ESKI,
  firsatYazanBaglami,
} from './crm';
import { fark, formFarklari } from './crmDenetimDegerleri';
import { gonderimSuruyor, teklifIzi } from './crmEpostaGonderimleri';
import {
  dogrula,
  FIRSAT_KAPALI,
  firsatOnerisi,
  gecerliBaglanti,
  gorunenFirsat,
  secilenPaket,
  teklifAlanlari,
  teklifSatiri,
} from './crmTeklif';
import { baglantiBitisi } from './crmBaglantiKaydi';
import { baglantiBelgesi } from './crmEposta';
import { ASAMALAR, type TeklifKalemiKaydi, type TeklifKaydi } from './crmVeri';
import { API, hata, HATALAR, yanit } from './yardimci';

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

/** Para alanının taşıyabildiği en büyük tutar. */
const EN_BUYUK_TUTAR = 999_999_999_999;

/** Satışçının yazdığı fırsat tutarı. Alan yoksa `null` döner ve teklifin önerdiği tutar yazılır. */
function yazilanTutar(govde: Record<string, unknown>) {
  if (!('tutar' in govde)) return null;
  const tutar = typeof govde.tutar === 'number' ? Math.round(govde.tutar * 100) / 100 : NaN;
  return tutar > 0 && tutar <= EN_BUYUK_TUTAR
    ? tutar
    : hata(400, 'tutar-gecersiz', 'Tutarı rakamla yazın. Tutar 0’dan büyük olmalı.');
}

/** Kalemin denetim satırındaki hâli. Fiyat ürün listesindeki lira fiyatıdır. */
function kalemMetni(k: TeklifKalemiKaydi): string {
  const iskonto = String(Math.round(k.iskonto_orani * 10_000) / 100).replace('.', ',');
  return [
    `${k.miktar} adet ${k.urun_adi ?? k.urun_kodu}`,
    `birim fiyatı ${kurussuzTutarMetni(k.birim_fiyat ?? 0)}`,
    ...(k.iskonto_orani ? [`iskontosu yüzde ${iskonto}`] : []),
    ...(k.kapsam ? [`kapsamı ${k.kapsam}`] : []),
  ].join(', ');
}

/** Teklifin formdaki değerleri. Kalem listesi tek değerdir, her satırda bir kalem vardır. */
const teklifDegerleri = (t: TeklifKaydi) => ({
  para_birimi: t.para_birimi,
  gecerlilik_tarihi: t.gecerlilik_tarihi,
  sunum: t.sunum ?? 'toplam',
  kalemler: t.kalemler.map(kalemMetni).join('\n'),
  kapak_yazisi: t.kapak_yazisi,
  kosullar: t.kosullar,
});

export const crmTeklifIslemiIsleyicileri: HttpHandler[] = [
  http.put(`${API}/crm/teklifler/:kod`, async ({ params, request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    if (teklif.durum === 'taslak' && !acikMi(firsat)) return FIRSAT_KAPALI();
    const govde = await govdeOku(request);
    if (govde.surum !== teklif.surum) return SURUM_ESKI();
    if (teklif.durum !== 'taslak') {
      return hata(
        409,
        'teklif-taslak-degil',
        'Yalnız taslak teklif düzenlenir. Bu teklifi kopyalayın ve kopyayı değiştirin.',
      );
    }
    const alanlar = govde.alanlar;
    if (
      teklif.sunum === 'secenek' &&
      !(typeof alanlar === 'object' && alanlar !== null && 'sunum' in alanlar)
    ) {
      // Eski bir ekran bu alanı bilmez. Alan boş sayılsaydı paketler toplanırdı.
      return hata(
        400,
        'sunum-gerekli',
        'Bu teklifte paketler var. Sayfayı yenileyin ve teklifi yeniden kaydedin.',
      );
    }
    const suren = gonderimSuruyor(teklif.kod);
    if (suren) return suren;
    const sonuc = dogrula(alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const eski = teklifDegerleri(teklif);
    Object.assign(teklif, teklifAlanlari(sonuc));
    teklif.surum = sonrakiSurum(teklif.surum);
    // Müşteri eski fiyatı onaylayamaz. Paylaşılan belge de yenilenir.
    const baglanti = gecerliBaglanti(teklif.kod);
    if (baglanti) {
      baglanti.belge_html = baglantiBelgesi(b, teklif, firsat);
      baglanti.teklif_izi = teklifIzi(teklif.kod);
      baglanti.bitis_tarihi = baglantiBitisi(teklif);
    }
    denetimYaz(
      b,
      'kayit-degisikligi',
      `${teklif.kod} numaralı teklifi düzenledi.`,
      { kod: teklif.kod, ad: `${teklif.kod} numaralı teklif` },
      formFarklari(formAlanlari(b, 'teklif'), eski, teklifDegerleri(teklif)),
    );
    return yanit(teklifSatiri(b, teklif, firsat));
  }),

  // Tutar gelmezse teklifin önerdiği tutar yazılır. Satışçı fırsatın kendi tutarını da gönderebilir.
  http.post(`${API}/crm/teklifler/:kod/firsata-isle`, async ({ params, request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const yazilan = yazilanTutar(govde);
    if (yazilan instanceof HttpResponse) return yazilan;
    if (govde.surum !== teklif.surum) return SURUM_ESKI();
    if (teklif.durum !== 'kabul') {
      return hata(409, 'teklif-kabul-degil', 'Müşteri bu teklifi henüz kabul etmedi.');
    }
    if (teklif.sunum === 'secenek' && !secilenPaket(teklif)) {
      return hata(
        409,
        'paket-secilmedi',
        'Bu teklifte seçilen paket yok. Önce müşterinin seçtiği paketi yazın.',
      );
    }
    const oneri = firsatOnerisi(teklif, firsat);
    if (!oneri) return hata(409, 'firsat-kapali', 'Bu fırsat zaten kapandı.');
    if (govde.firsat_surumu !== firsat.surum) return SURUM_ESKI();
    const tutar = yazilan ?? oneri.yeni_tutar;
    const degisti = tutar !== oneri.firsat_tutari;
    const farklar = [
      ...fark('Aşama', ASAMALAR.find((x) => x.kod === firsat.asama)?.ad, 'Kazanıldı'),
      ...fark('Tutar (₺)', kurussuzTutarMetni(firsat.tutar), kurussuzTutarMetni(tutar)),
    ];
    firsat.tutar = tutar;
    firsat.asama = 'kazanildi';
    firsat.kayip_nedeni = null;
    firsat.surum = sonrakiSurum(firsat.surum);
    hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, {
      tur: 'durum',
      ek: 'Kazanıldı',
      asama: true,
    });
    denetimYaz(
      b,
      'kayit-degisikligi',
      `“${firsat.ad}” adlı fırsatı ${teklif.kod} numaralı teklifle “Kazanıldı” aşamasına taşıdı${
        degisti ? ' ve tutarını güncelledi.' : '. Fırsatın tutarını değiştirmedi.'
      }`,
      firsat,
      farklar,
    );
    return yanit(teklifSatiri(b, teklif, firsat));
  }),
];
