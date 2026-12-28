import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { API, baglamAl, bosYanit, hata, yanit, type Baglam } from './yardimci';

/** Örnek kişinin değiştirdiği ad ve telefon bellekte tutulur. Sayfa yenilenince silinir. */
const degisenler = new Map<string, Sema<'HesabimGuncelleme'>>();

/** Testler arasında örnek değişiklikleri siler. */
export function hesabimiSifirla(): void {
  degisenler.clear();
}

/** Örnek hesabın parolası. Yalnız örnek API kabul eder. Gerçek bir parola değildir. */
export const ORNEK_HESAP_PAROLASI = 'ornek-parola';

function hesap(b: Baglam): Sema<'Hesabim'> {
  const parcalar = b.oturum.kullanici.ad.split(' ');
  const degisen = degisenler.get(b.oturum.kullanici.eposta);
  return {
    ad: degisen?.ad ?? parcalar.slice(0, -1).join(' '),
    soyad: degisen?.soyad ?? parcalar.at(-1) ?? '',
    eposta: b.oturum.kullanici.eposta,
    telefon: degisen?.telefon ?? '',
    resim: null,
    rol: b.oturum.aktif_rol,
    proje: b.oturum.proje,
    proje_adi: b.oturum.proje_adi ?? b.oturum.proje,
    ortak_kodu: b.ortakKodu,
    parola_var: true,
  };
}

const metin = (deger: unknown) => (typeof deger === 'string' ? deger.trim() : '');

export const hesabimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/hesabim`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(hesap(b));
  }),

  http.put(`${API}/hesabim`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const ad = metin(govde?.ad);
    if (!ad) return hata(400, 'ad-gerekli', 'Adınızı yazın.');
    degisenler.set(b.oturum.kullanici.eposta, {
      ad,
      soyad: metin(govde?.soyad),
      telefon: metin(govde?.telefon),
    });
    return yanit(hesap(b));
  }),

  http.post(`${API}/hesabim/parola`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (govde?.mevcut !== ORNEK_HESAP_PAROLASI) {
      return hata(400, 'parola-yanlis', 'Şu anki parolanız yanlış. Kontrol edip yeniden yazın.');
    }
    return yanit({ ...hesap(b), diger_oturumlar_kapandi: true });
  }),

  http.post(`${API}/hesabim/diger-oturumlar/kapat`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : bosYanit();
  }),
];
