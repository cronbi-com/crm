/**
 * Hakediş uçlarının tek kapısı. Müşteri desteği hakediş, prim ve ödeme bilgisini görmez.
 *
 * Backend aynı kuralı tek yerde uygular (`sales_partner_core/baglam.py` içindeki `hakedis_kapisi`).
 * Bu işleyiciler listenin en başında durur. Rol görebiliyorsa istek asıl işleyiciye geçer.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { API, baglamAl, HATALAR } from './yardimci';

/** Hakediş modülünün yolları. Sondaki `*` alt yolları da kapsar. */
const HAKEDIS_YOLLARI = [
  'hakedis',
  'hakedis/*',
  'ozet',
  'hareketler',
  'musteriler',
  'musteriler/*',
  'ortaklar',
  'ortaklar/*',
  'ag',
  'ag/*',
  'profil',
  'baglantilar',
  'baglantilar/*',
  'yonetim/*',
  'ay-kapanisi/*',
  'takvim',
  'odemeler',
  'belgeler',
  'vergi/*',
  'karlilik',
  'turler',
  'turler/*',
  'kural-bloklari',
  'kural-matrisi',
  'sema/*',
  'senaryolar',
  'senaryolar/*',
  'taslaklar',
  'taslaklar/*',
  'asistan/isler',
  'asistan/arama',
  'suzgec/*',
  'aciklama/*',
  'rapor/*',
  'dashboard/hakedis',
] as const;

export const hakedisKapisiIsleyicileri: HttpHandler[] = HAKEDIS_YOLLARI.map((yol) =>
  http.all(`${API}/${yol}`, () => {
    const b = baglamAl();
    // Oturum hatasını asıl işleyici verir. Yanıt dönmezse sıradaki işleyici çalışır.
    return b instanceof HttpResponse || b.hakedisGorur ? undefined : HATALAR.yetkiYok();
  }),
);
