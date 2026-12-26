/**
 * Yardım ekranının iletişim kişileri.
 *
 * Örnek API sunucu gibi davranır:
 * - Oturumu açık her rol okur. Kişiler oturumdaki projenin kişileridir.
 * - Adresleri işletme sahibi e-posta ayarları formunda girer. Değerler projenin ayarında durur.
 * - Adresi girilmemiş kişide `eposta` boştur. Cümle adresin girilmediğini ve kimin gireceğini söyler.
 * - Ön yüzde adres yoktur. Örnek adresler yalnız örnek veridedir: `crmEpostaVeri.ts`.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu } from './crm';
import type { Sema } from './tipler';
import { API, baglamAl, yanit, type Baglam } from './yardimci';

type Kisi = Sema<'YardimKisisi'>;
type Rol = Sema<'YardimKisiRolu'>;

/** Kişilerin ekrandaki sırası ve adı girilmemişse konuya bakan ekibin adı. */
const ROLLER: ReadonlyArray<{ rol: Rol; ekip: string }> = [
  { rol: 'muhasebe', ekip: 'muhasebe ekibi' },
  { rol: 'operasyon', ekip: 'operasyon ekibi' },
  { rol: 'sahip', ekip: 'işletme sahibi' },
];

function kisi(b: Baglam, rol: Rol, ekip: string): Kisi {
  const alanlar = crmDeposu().eposta.alanlar;
  const ad = (alanlar[`yardim_${rol}_adi`] ?? '').trim() || null;
  const eposta = (alanlar[`yardim_${rol}_eposta`] ?? '').trim() || null;
  if (eposta === null) {
    return {
      rol,
      ad,
      eposta: null,
      ayarli: false,
      // İşletme sahibi adresi kendisi girer. Cümle ona ekranın adını söyler.
      cumle:
        b.rol === 'sahip'
          ? 'Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin.'
          : 'Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer.',
    };
  }
  return { rol, ad, eposta, ayarli: true, cumle: `Bu konuya ${ad ?? ekip} bakar.` };
}

export const yardimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/yardim/kisiler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit({
      kisiler: ROLLER.map(({ rol, ekip }) => kisi(b, rol, ekip)),
    } satisfies Sema<'YardimKisileri'>);
  }),
];
