/**
 * Kayıtlı teklifin iki işi: taslağı düzenlemek ve kabul edilen teklifi fırsata işlemek.
 *
 * Yalnız taslak düzenlenir. Kabul edilen teklif fırsatı kendiliğinden değiştirmez.
 * Kullanıcı isteyince fırsatın tutarı ve aşaması birlikte yazılır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  acikMi,
  crmDeposu,
  denetimYaz,
  hareketEkle,
  sonrakiSurum,
  SURUM_ESKI,
  firsatYazanBaglami,
} from './crm';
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
    Object.assign(teklif, teklifAlanlari(sonuc));
    teklif.surum = sonrakiSurum(teklif.surum);
    // Müşteri eski fiyatı onaylayamaz. Paylaşılan belge de yenilenir.
    const baglanti = gecerliBaglanti(teklif.kod);
    if (baglanti) {
      baglanti.belge_html = baglantiBelgesi(b, teklif, firsat);
      baglanti.teklif_izi = teklifIzi(teklif.kod);
      baglanti.bitis_tarihi = baglantiBitisi(teklif);
    }
    denetimYaz(b, 'kayit-degisikligi', `${teklif.kod} numaralı teklifi düzenledi.`, {
      kod: teklif.kod,
      ad: `${teklif.kod} numaralı teklif`,
    });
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
    );
    return yanit(teklifSatiri(b, teklif, firsat));
  }),
];
