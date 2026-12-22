import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { API, baglamAl, HATALAR, yanit } from './yardimci';
import { blokSemasi, kuralDurumu } from './kurallar';

/** Şemalar gizli değildir. Oturumu olan her kullanıcı okur. */
export const semaIsleyicileri: HttpHandler[] = [
  http.get(`${API}/sema/ortak-turu/:tur`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = kuralDurumu().turler.find((t) => t.kod === String(params.tur));
    if (!tur) return HATALAR.kayitYok();
    return yanit({ tur: tur.kod, sema: tur.alan_semasi } satisfies Sema<'SemaBelgesi'>);
  }),

  http.get(`${API}/sema/kural-blogu/:tur`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = String(params.tur);
    const sema = blokSemasi(tur);
    if (!sema) return HATALAR.kayitYok();
    return yanit({ tur, sema } satisfies Sema<'SemaBelgesi'>);
  }),
];
