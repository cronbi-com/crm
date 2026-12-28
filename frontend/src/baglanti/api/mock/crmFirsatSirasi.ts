/**
 * Örnek API'nin önceki ve sıradaki fırsat ucu.
 * Aynı kural backend'de `crm/firsat_sirasi.py` dosyasındadır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { gorunenFirsatlar, listeSatirlari, suz } from './crm';
import { aramaOku } from './crmSayfalama';
import { ASAMALAR } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, hata, HATALAR, yanit } from './yardimci';

const komsu = (f: { kod: string; ad: string } | undefined): Sema<'CrmFirsatKomsulari'>['onceki'] =>
  f ? { kod: f.kod, ad: f.ad } : null;

const asamaYeri = (kod: string) => ASAMALAR.findIndex((a) => a.kod === kod);

export const crmFirsatSirasiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/firsatlar/:kod/komsular`, ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const asama = sorgu.get('asama');
    if (asama !== null && asamaYeri(asama) < 0) {
      return hata(400, 'asama-gecersiz', 'Aşama listedeki aşamalardan biri olmalı.');
    }
    if (!gorunenFirsatlar(b).some((f) => f.kod === params.kod)) return HATALAR.kayitYok();
    const suzulen = suz('firsat', sorgu, listeSatirlari(b, 'firsat', aramaOku(sorgu)));
    if (suzulen instanceof HttpResponse) return suzulen;
    // Sıralama seçilmediyse ekran fırsatları aşama sırasıyla dizer.
    const sirali = sorgu.get('sirala')
      ? suzulen
      : [...suzulen].sort((x, y) => asamaYeri(x.asama) - asamaYeri(y.asama));
    const liste = sirali.filter((f) => asama === null || f.asama === asama);
    const sira = liste.findIndex((f) => f.kod === params.kod);
    return yanit({
      onceki: komsu(liste[sira - 1]),
      // Fırsat listeden çıktıysa sıra -1 olur. O zaman sıradaki fırsat listenin ilk fırsatıdır.
      sonraki: komsu(liste[sira + 1]),
      sira: sira < 0 ? null : sira + 1,
      toplam: liste.length,
    } satisfies Sema<'CrmFirsatKomsulari'>);
  }),
];
