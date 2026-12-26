/**
 * Müşteri ile CRM kurumunun eşleşmesi. Kural backend'deki `musteri_eslesme.py` ile aynıdır.
 * Örnek müşterilerin fırsat bağı yoktur. Bu yüzden burada yalnız sadeleşmiş adlar karşılaştırılır.
 * Aynı adda birden çok kurum varsa eşleşme kurulmaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, kurumBul, sade } from './crm';
import { musteriGorebilir } from './musteriler';
import type { Sema } from './tipler';
import { musteriHaritasi, musteriler } from './veri';
import { API, baglamAl, gorebilir, HATALAR, yanit, type Baglam } from './yardimci';

/** Adı müşterinin adıyla aynı olan tek kurum. Kullanıcı kurumu göremiyorsa eşleşme yoktur. */
function eslesenKurum(b: Baglam, ad: string) {
  const aranan = sade(ad);
  if (!aranan) return null;
  const benzer = crmDeposu().kurumlar.filter(
    (k) => gorebilir(b, k.sahip_kodu) && sade(k.ad) === aranan,
  );
  return benzer.length === 1 ? (benzer[0] ?? null) : null;
}

export const musteriEslesmeIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/kurumlar/:kod/musteriler`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kurum = kurumBul(String(params.kod));
    if (!kurum || !gorebilir(b, kurum.sahip_kodu)) return HATALAR.kayitYok();
    // Müşteri kartı hakediş modülündedir. Hakedişi göremeyen rol eşleşen müşteriyi de görmez.
    if (!b.hakedisGorur) return yanit({ musteriler: [] } satisfies Sema<'CrmKurumMusterileri'>);
    return yanit({
      musteriler: musteriler
        .filter((m) => musteriGorebilir(b, m) && eslesenKurum(b, m.ad)?.kod === kurum.kod)
        .map((m) => ({ kod: m.kod, ad: m.ad, durum: m.durum })),
    } satisfies Sema<'CrmKurumMusterileri'>);
  }),

  http.get(`${API}/musteriler/:kod/kurum`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const m = musteriHaritasi.get(String(params.kod));
    if (!m || !musteriGorebilir(b, m)) return HATALAR.kayitYok();
    const kurum = eslesenKurum(b, m.ad);
    return yanit({
      kurum: kurum ? { kod: kurum.kod, ad: kurum.ad } : null,
    } satisfies Sema<'MusteriKurumu'>);
  }),
];
