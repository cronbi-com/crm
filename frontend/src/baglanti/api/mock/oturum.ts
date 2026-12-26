/**
 * Oturum alanının örnek API işleyicileri.
 *
 * Üç grup uç vardır:
 * 1. Uygulama API'si: `GET|POST|DELETE /api/v1/oturum`.
 * 2. Frappe'nin kendi uçları: `POST /api/method/login` ve `POST /api/method/logout`.
 * 3. Keycloak dönüşü: `POST /api/v1/oturum/keycloak`. Testlerde örnek kimlik sağlayıcı kullanılır.
 *
 * Bütün kişiler örnektir. E-posta adresleri `.test` ile biter. Gerçek parola yoktur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { ornekOrtakSec } from './oturumOrtakSecimi';
import {
  oturumAcikMi,
  oturumDurumunuSifirla,
  oturumuAc,
  oturumuKapat,
  ornekOturum,
  ornekProje,
} from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import type { Proje, Rol, Sema } from './tipler';
import { hakedisKayitlari, meta, ortaklar, ortakHaritasi, turler } from './veri';
import { API, baglamAl, bosYanit, hata, yanit, type OrnekYanit } from './yardimci';

/** Örnek kişilerin ortak parolası. Yalnız örnek API kabul eder. Gerçek bir parola değildir. */
export const ORNEK_PAROLA = 'ornek-parola';

/** Bu e-postayla giriş "çok deneme" (429) yanıtını gösterir. */
export const COK_DENEME_EPOSTASI = 'cok-deneme@ornek.test';

/** Çıkıştan sonra örnek oturum sekme yenilense de kapalı kalsın diye kullanılır. */
export const ORNEK_OTURUM_KAPALI_ANAHTARI = 'sp-ornek-oturum-kapali';

/** Testlerdeki örnek Keycloak alanı. Gerçek bir sunucu değildir. */
export const ORNEK_KEYCLOAK = {
  saglayiciAdresi: 'https://kimlik.ornek.test/realms/sales-partner',
  istemciKimligi: 'sales-partner-web',
} as const;

const FRAPPE = '*/api/method';

export type OrnekKisi = {
  /** Sabit kimlik: `sahip`, `ag-lideri`, `ortak-marka-elcisi` gibi. */
  kimlik: string;
  rol: Rol;
  ad: string;
  eposta: string;
  ortakKodu: string | null;
  /** Ortak rolünde ortak türünün kodu ve adı. Sunucu verisinden gelir. */
  turKodu: string | null;
  turAdi: string | null;
};

const PERSONEL: ReadonlyArray<Pick<OrnekKisi, 'kimlik' | 'rol' | 'ad' | 'eposta'>> = [
  { kimlik: 'sahip', rol: 'sahip', ad: 'Murat Bey', eposta: 'murat@ornek.test' },
  { kimlik: 'muhasebe', rol: 'muhasebe', ad: 'Elif Aksoy', eposta: 'muhasebe@ornek.test' },
  { kimlik: 'operasyon', rol: 'operasyon', ad: 'Kerem Polat', eposta: 'operasyon@ornek.test' },
  { kimlik: 'destek', rol: 'destek', ad: 'Derya Acar', eposta: 'destek@ornek.test' },
];

/** Örnek API'nin her projedeki varsayılan çözüm ortağı ve ağ lideri. */
const VARSAYILAN_COZUM = (proje: Proje) => `${proje}-cozum-05`;
const AG_LIDERI = (proje: Proje) => `${proje}-cozum-03`;

/** Bu ay en çok satırı olan etkin ortak seçilir. Böylece ekranlarda veri görünür. */
function turunOrnekOrtagi(proje: Proje, tur: string): string | null {
  if (tur === 'cozum-ortagi') return VARSAYILAN_COZUM(proje);
  const satirSayisi = new Map<string, number>();
  for (const satir of hakedisKayitlari) {
    if (satir.ay === meta.bu_ay) {
      satirSayisi.set(satir.ortak_kodu, (satirSayisi.get(satir.ortak_kodu) ?? 0) + 1);
    }
  }
  const adaylar = ortaklar
    .filter((o) => o.proje === proje && o.tur === tur && o.durum === 'etkin')
    .sort(
      (a, b) =>
        (satirSayisi.get(b.kod) ?? 0) - (satirSayisi.get(a.kod) ?? 0) || a.kod.localeCompare(b.kod),
    );
  return adaylar[0]?.kod ?? null;
}

function ortakKisisi(kimlik: string, rol: Rol, kod: string): OrnekKisi | null {
  const ortak = ortakHaritasi.get(kod);
  if (!ortak) return null;
  return {
    kimlik,
    rol,
    ad: ortak.ad,
    eposta: ortak.eposta,
    ortakKodu: ortak.kod,
    turKodu: ortak.tur,
    turAdi: ortak.tur_adi,
  };
}

/**
 * Geliştirmede seçilebilen örnek kişiler: Sahip, Muhasebe, Operasyon, Ağ lideri
 * ve dört ortak türünün her birinden bir ortak.
 */
export function ornekKisiler(proje: Proje = ornekProje()): OrnekKisi[] {
  const kisiler: OrnekKisi[] = PERSONEL.map((p) => ({
    ...p,
    ortakKodu: null,
    turKodu: null,
    turAdi: null,
  }));
  const lider = ortakKisisi('ag-lideri', 'ag-lideri', AG_LIDERI(proje));
  if (lider) kisiler.push(lider);
  for (const tur of turler) {
    const kod = turunOrnekOrtagi(proje, tur.kod);
    const kisi = kod ? ortakKisisi(`ortak-${tur.kod}`, 'ortak', kod) : null;
    if (kisi) kisiler.push(kisi);
  }
  return kisiler;
}

function kisiBul(eposta: string): OrnekKisi | undefined {
  const aranan = eposta.trim().toLocaleLowerCase('tr');
  return ornekKisiler().find((k) => k.eposta.toLocaleLowerCase('tr') === aranan);
}

// ---------------------------------------------------------------------------
// Oturum durumu
// ---------------------------------------------------------------------------

let csrfBelirteci: string | null = null;

function rastgele(): string {
  const baytlar = new Uint8Array(16);
  crypto.getRandomValues(baytlar);
  return Array.from(baytlar, (b) => b.toString(16).padStart(2, '0')).join('');
}

function kapaliIsaretiniYaz(kapali: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (kapali) window.sessionStorage.setItem(ORNEK_OTURUM_KAPALI_ANAHTARI, '1');
    else window.sessionStorage.removeItem(ORNEK_OTURUM_KAPALI_ANAHTARI);
  } catch {
    // Depo kapalıysa durum yalnız bellekte kalır.
  }
}

function kapaliIsaretiVarMi(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.sessionStorage.getItem(ORNEK_OTURUM_KAPALI_ANAHTARI) === '1'
    );
  } catch {
    return false;
  }
}

// Örnek oturum açık başlar. Kullanıcı çıkış yaptıysa sekme yenilense de kapalı kalır.
if (kapaliIsaretiVarMi()) oturumuKapat();

type VerilenKod = { ozet: string; donusAdresi: string; nonce: string; eposta: string };
const verilenKodlar = new Map<string, VerilenKod>();

function kisiyleAc(kisi: OrnekKisi): void {
  ornekRolSec(kisi.rol);
  ornekOrtakSec(kisi.rol === 'ortak' ? kisi.ortakKodu : null);
  oturumuAc();
  kapaliIsaretiniYaz(false);
  csrfBelirteci = rastgele();
}

function kapat(): void {
  oturumuKapat();
  kapaliIsaretiniYaz(true);
  csrfBelirteci = null;
}

function oturumYaniti(): OrnekYanit {
  csrfBelirteci ??= rastgele();
  return yanit({ ...ornekOturum(), csrf_belirteci: csrfBelirteci });
}

/** Testler her testten sonra çağırır. */
export function ornekOturumuSifirla(): void {
  oturumDurumunuSifirla();
  ornekOrtakSec(null);
  kapaliIsaretiniYaz(false);
  csrfBelirteci = null;
  verilenKodlar.clear();
}

// ---------------------------------------------------------------------------
// Frappe biçimindeki yanıtlar
// ---------------------------------------------------------------------------

function frappeHatasi(durum: number, excType: string, mesaj: string): OrnekYanit {
  return HttpResponse.json({ exc_type: excType, message: mesaj }, { status: durum });
}

async function girisBilgisiOku(istek: Request): Promise<{ usr: string; pwd: string }> {
  const tur = istek.headers.get('Content-Type') ?? '';
  if (tur.includes('application/json')) {
    const govde = (await istek.json().catch(() => null)) as Record<string, unknown> | null;
    return {
      usr: typeof govde?.usr === 'string' ? govde.usr : '',
      pwd: typeof govde?.pwd === 'string' ? govde.pwd : '',
    };
  }
  const form = new URLSearchParams(await istek.text().catch(() => ''));
  return { usr: form.get('usr') ?? '', pwd: form.get('pwd') ?? '' };
}

// ---------------------------------------------------------------------------
// Örnek kimlik sağlayıcı (Keycloak yerine, yalnız testlerde)
// ---------------------------------------------------------------------------

async function s256(metin: string): Promise<string> {
  const ozet = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(metin));
  let ikili = '';
  for (const bayt of new Uint8Array(ozet)) ikili += String.fromCharCode(bayt);
  return btoa(ikili).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Keycloak'ın yaptığı işi taklit eder. Yetki adresini denetler. Kullanıcı giriş yapmış
 * sayılır. Tarayıcının döneceği adresi üretir. Kod tek kullanımlıktır.
 */
export function ornekKimlikSaglayicisi() {
  return {
    yetkilendir(yetkiAdresi: string, eposta: string): string {
      const adres = new URL(yetkiAdresi);
      const p = adres.searchParams;
      const beklenen = `${ORNEK_KEYCLOAK.saglayiciAdresi}/protocol/openid-connect/auth`;
      if (`${adres.origin}${adres.pathname}` !== beklenen) throw new Error('Yanlış yetki adresi.');
      if (p.get('client_id') !== ORNEK_KEYCLOAK.istemciKimligi) throw new Error('Yanlış istemci.');
      if (p.get('response_type') !== 'code') throw new Error('Yalnız kod akışı desteklenir.');
      if (p.get('code_challenge_method') !== 'S256') throw new Error('PKCE S256 gerekir.');
      const ozet = p.get('code_challenge');
      const donusAdresi = p.get('redirect_uri');
      const durum = p.get('state');
      if (!ozet || !donusAdresi || !durum) throw new Error('Eksik parametre.');
      const kod = rastgele();
      verilenKodlar.set(kod, { ozet, donusAdresi, nonce: p.get('nonce') ?? '', eposta });
      const donus = new URL(donusAdresi);
      donus.searchParams.set('code', kod);
      donus.searchParams.set('state', durum);
      donus.searchParams.set('session_state', rastgele());
      donus.searchParams.set('iss', ORNEK_KEYCLOAK.saglayiciAdresi);
      return donus.href;
    },
  };
}

// ---------------------------------------------------------------------------
// İşleyiciler
// ---------------------------------------------------------------------------

export const oturumIsleyicileri: HttpHandler[] = [
  http.get(`${API}/oturum`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return oturumYaniti();
  }),

  http.post(`${API}/oturum`, async ({ request }) => {
    const govde = (await request.json().catch(() => null)) as Partial<
      Sema<'OturumAcIstegi'>
    > | null;
    if (!govde?.eposta || !govde.parola) {
      return hata(401, 'giris-hatali', 'E-posta ya da parola eksik. Lütfen ikisini de yazın.');
    }
    const kisi = kisiBul(govde.eposta);
    if (kisi) kisiyleAc(kisi);
    else {
      oturumuAc(govde.eposta);
      kapaliIsaretiniYaz(false);
    }
    return oturumYaniti();
  }),

  http.delete(`${API}/oturum`, () => {
    kapat();
    return bosYanit();
  }),

  http.post(`${API}/oturum/keycloak`, async ({ request }) => {
    const govde = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const kod = typeof govde?.kod === 'string' ? govde.kod : '';
    const kayit = verilenKodlar.get(kod);
    verilenKodlar.delete(kod);
    if (!kayit) {
      return hata(400, 'keycloak-kod-gecersiz', 'Giriş kodu geçersiz. Yeniden giriş yapın.');
    }
    const dogrulayici = typeof govde?.kod_dogrulayici === 'string' ? govde.kod_dogrulayici : '';
    if ((await s256(dogrulayici)) !== kayit.ozet) {
      return hata(400, 'keycloak-pkce-hatali', 'Giriş doğrulanamadı. Yeniden giriş yapın.');
    }
    if (govde?.donus_adresi !== kayit.donusAdresi || govde.nonce !== kayit.nonce) {
      return hata(400, 'keycloak-donus-hatali', 'Giriş doğrulanamadı. Yeniden giriş yapın.');
    }
    const kisi = kisiBul(kayit.eposta);
    if (!kisi) {
      return hata(403, 'hesap-yok', 'Bu hesap sistemde kayıtlı değil. Yöneticinize yazın.');
    }
    kisiyleAc(kisi);
    return oturumYaniti();
  }),

  http.post(`${FRAPPE}/login`, async ({ request }) => {
    const { usr, pwd } = await girisBilgisiOku(request);
    if (usr.trim().toLocaleLowerCase('tr') === COK_DENEME_EPOSTASI) {
      return frappeHatasi(429, 'TooManyRequestsError', 'Too Many Requests');
    }
    const kisi = kisiBul(usr);
    if (!kisi || pwd !== ORNEK_PAROLA) {
      return frappeHatasi(401, 'AuthenticationError', 'Invalid Login. Try again.');
    }
    kisiyleAc(kisi);
    return HttpResponse.json({ message: 'Logged In', home_page: '/app', full_name: kisi.ad });
  }),

  http.post(`${FRAPPE}/logout`, ({ request }) => {
    if (oturumAcikMi()) {
      const gelen = request.headers.get('X-Frappe-CSRF-Token');
      if (!csrfBelirteci || gelen !== csrfBelirteci) {
        return frappeHatasi(400, 'CSRFTokenError', 'Invalid Request');
      }
    }
    kapat();
    return HttpResponse.json({});
  }),
];
