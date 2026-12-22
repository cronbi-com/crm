import {
  donusAdresiniAl,
  donusAdresiniKaydet,
  GIRIS_YOLU,
  oturumGorulduIsaretle,
} from '../donusAdresi';
import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import {
  OTURUM_HATA_KODLARI,
  OturumHatasi,
  type GirisBilgisi,
  type Oturum,
  type OturumPortu,
} from '../port';
import {
  hataOlustur,
  istekci,
  oturumaCevir,
  oturumuOku,
  sayfadakiCsrf,
  sunucuHatasi,
  tarayiciKonumu,
  type KonumPortu,
} from './ortak';
import { kodOzeti, rastgeleMetin } from './pkce';

export type { KonumPortu } from './ortak';

/**
 * Keycloak oturum uyarlayıcısı.
 *
 * Akış OIDC Authorization Code + PKCE akışıdır. Ayrıntı:
 * `docs/kararlar/0007-keycloak-ve-frappe-oturumu.md`.
 *
 * 1. `girisYap` PKCE doğrulayıcısı, `state` ve `nonce` üretir. Bunları sekmenin
 *    oturum deposuna yazar. Tarayıcıyı Keycloak giriş sayfasına gönderir.
 * 2. Keycloak kullanıcıyı `/giris?code=...&state=...` adresine geri gönderir.
 * 3. `mevcutOturum` bu dönüşü görür. `state` değerini denetler. Kodu ve doğrulayıcıyı
 *    `POST /api/v1/oturum/keycloak` ucuna gönderir.
 * 4. Frappe kodu Keycloak ile takas eder. Kimlik belirtecini doğrular. Kendi oturumunu açar.
 *    Yanıt normal oturum bilgisidir.
 * 5. Sonra her şey Frappe oturumuyla yürür. Keycloak belirteçleri tarayıcıya hiç gelmez.
 *
 * Ayar yoksa uyarlayıcı "hazır değil" hatası verir. Ayar `VITE_KEYCLOAK_ADRESI` ve
 * `VITE_KEYCLOAK_ISTEMCI` ortam değişkenlerinden okunur. Seçim `VITE_OTURUM_UYARLAYICI=keycloak`
 * ile yapılır.
 */

export type KeycloakAyari = {
  /** Keycloak alanının adresi. Örnek: `https://kimlik.ornek.test/realms/sales-partner`. */
  saglayiciAdresi: string;
  /** Keycloak'taki açık istemcinin kimliği. */
  istemciKimligi: string;
  /** İstenen kapsamlar. Varsayılan `openid profile email`. */
  kapsam?: string;
};

export type KeycloakSecenegi = {
  /** Verilmezse ortam değişkenlerinden okunur. `null` ise uyarlayıcı hazır değildir. */
  ayar?: KeycloakAyari | null;
  tabanAdres?: string;
  frappeAdresi?: string;
  fetchFn?: typeof fetch;
  konum?: KonumPortu;
};

const ISTEK_ANAHTARI = 'sp-keycloak-istek';

type BekleyenIstek = { durum: string; dogrulayici: string; nonce: string; donus: string };

function ortamAyari(): KeycloakAyari | null {
  const adres: unknown = import.meta.env.VITE_KEYCLOAK_ADRESI;
  const istemci: unknown = import.meta.env.VITE_KEYCLOAK_ISTEMCI;
  if (typeof adres !== 'string' || adres === '' || typeof istemci !== 'string' || istemci === '') {
    return null;
  }
  return { saglayiciAdresi: adres.replace(/\/+$/, ''), istemciKimligi: istemci };
}

function hazirDegil(): OturumHatasi {
  return new OturumHatasi(OTURUM_HATA_KODLARI.hazirDegil, 'Keycloak ile giriş henüz hazır değil.');
}

function dogrulanamadi(durum: number | null = null): OturumHatasi {
  return new OturumHatasi(
    GIRIS_HATA_KODLARI.kimlikDogrulanamadi,
    'Giriş doğrulanamadı. Yeniden giriş yapın.',
    durum,
  );
}

function hesapYok(): OturumHatasi {
  return new OturumHatasi(
    GIRIS_HATA_KODLARI.hesapYok,
    'Bu hesap sistemde kayıtlı değil. Yöneticinize yazın.',
    403,
  );
}

function depo(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function bekleyenIstegiYaz(istek: BekleyenIstek): void {
  depo()?.setItem(ISTEK_ANAHTARI, JSON.stringify(istek));
}

/** Bekleyen isteği bir kez okur ve siler. Biçim bozuksa `null` döner. */
function bekleyenIstegiAl(): BekleyenIstek | null {
  const d = depo();
  const ham = d?.getItem(ISTEK_ANAHTARI) ?? null;
  d?.removeItem(ISTEK_ANAHTARI);
  if (!ham) return null;
  try {
    const deger: unknown = JSON.parse(ham);
    if (typeof deger !== 'object' || deger === null) return null;
    const { durum, dogrulayici, nonce, donus } = deger as Record<string, unknown>;
    if (
      typeof durum !== 'string' ||
      typeof dogrulayici !== 'string' ||
      typeof nonce !== 'string' ||
      typeof donus !== 'string'
    ) {
      return null;
    }
    return { durum, dogrulayici, nonce, donus };
  } catch {
    return null;
  }
}

export function keycloakOturumUyarlayicisi(secenek: KeycloakSecenegi = {}): OturumPortu {
  const ayar = secenek.ayar === undefined ? ortamAyari() : secenek.ayar;
  const tabanAdres = secenek.tabanAdres ?? '/api/v1';
  const frappeAdresi = secenek.frappeAdresi ?? '';
  const konum = secenek.konum ?? tarayiciKonumu;
  const getir: typeof fetch = secenek.fetchFn ?? ((...a) => fetch(...a));
  const istek = istekci(getir);
  let bellektekiCsrf: string | null = null;
  /**
   * Keycloak dönüşünde çıkan hata. Kod tek kullanımlıktır ve adresten silinir.
   * Sorgu yeniden denerse aynı hata döner. Böylece kullanıcı nedeni görür.
   * Yeni giriş ya da çıkış hatayı siler.
   */
  let donusHatasi: unknown = null;

  function donusAdresi(): string {
    return `${new URL(konum.adres()).origin}${GIRIS_YOLU}`;
  }

  /** Keycloak dönüşünü tamamlar. Dönüş değilse `undefined` döner. */
  async function donusuTamamla(): Promise<Oturum | undefined> {
    const adres = new URL(konum.adres());
    const p = adres.searchParams;
    const donusMu = adres.pathname === GIRIS_YOLU && (p.has('code') || p.has('error'));
    if (!donusMu) return undefined;

    const bekleyen = bekleyenIstegiAl();
    // Kod adresten hemen silinir. Sayfa yenilenirse aynı kod ikinci kez gitmez.
    konum.adresiDegistir(GIRIS_YOLU);
    if (!bekleyen || p.get('state') !== bekleyen.durum || p.has('error')) {
      throw dogrulanamadi();
    }

    const yanit = await istek(`${tabanAdres}/oturum/keycloak`, 'POST', {
      govde: {
        kod: p.get('code'),
        kod_dogrulayici: bekleyen.dogrulayici,
        donus_adresi: donusAdresi(),
        nonce: bekleyen.nonce,
      },
    });
    if (yanit.status >= 500) throw await hataOlustur(yanit);
    if (yanit.status === 403) throw hesapYok();
    if (!yanit.ok) throw dogrulanamadi(yanit.status);
    const okunan = oturumaCevir(await yanit.json().catch(() => null));
    bellektekiCsrf = okunan.csrf;
    oturumGorulduIsaretle();
    donusAdresiniKaydet(bekleyen.donus);
    return okunan.oturum;
  }

  if (!ayar) {
    return {
      mevcutOturum: () => Promise.reject(hazirDegil()),
      girisYap: () => Promise.reject(hazirDegil()),
      cikisYap: () => Promise.reject(hazirDegil()),
      csrfBelirteci: () => null,
    };
  }

  const keycloakKoku = `${ayar.saglayiciAdresi}/protocol/openid-connect`;

  return {
    async mevcutOturum() {
      if (donusHatasi) throw donusHatasi;
      try {
        const tamamlanan = await donusuTamamla();
        if (tamamlanan) return tamamlanan;
      } catch (hata) {
        donusHatasi = hata;
        throw hata;
      }
      const okunan = await oturumuOku(istek, tabanAdres, konum);
      bellektekiCsrf = okunan?.csrf ?? null;
      return okunan?.oturum ?? null;
    },

    async girisYap(bilgi: GirisBilgisi) {
      donusHatasi = null;
      const simdi = new URL(konum.adres());
      const bekleyen: BekleyenIstek = {
        durum: rastgeleMetin(),
        dogrulayici: rastgeleMetin(48),
        nonce: rastgeleMetin(),
        donus: donusAdresiniAl() ?? `${simdi.pathname}${simdi.search}${simdi.hash}`,
      };
      bekleyenIstegiYaz(bekleyen);
      const yetki = new URL(`${keycloakKoku}/auth`);
      yetki.searchParams.set('client_id', ayar.istemciKimligi);
      yetki.searchParams.set('redirect_uri', donusAdresi());
      yetki.searchParams.set('response_type', 'code');
      yetki.searchParams.set('scope', ayar.kapsam ?? 'openid profile email');
      yetki.searchParams.set('code_challenge', await kodOzeti(bekleyen.dogrulayici));
      yetki.searchParams.set('code_challenge_method', 'S256');
      yetki.searchParams.set('state', bekleyen.durum);
      yetki.searchParams.set('nonce', bekleyen.nonce);
      const ipucu = bilgi.eposta.trim();
      if (ipucu) yetki.searchParams.set('login_hint', ipucu);
      // Parola Keycloak sayfasında yazılır. Bu uyarlayıcı parolayı hiç kullanmaz.
      konum.git(yetki.href);
      // Tarayıcı sayfadan ayrılır. Bu söz hiç tamamlanmaz.
      return new Promise<Oturum>(() => undefined);
    },

    async cikisYap() {
      donusHatasi = null;
      const yanit = await istek(`${frappeAdresi}/api/method/logout`, 'POST', {
        csrf: bellektekiCsrf ?? sayfadakiCsrf(),
      });
      if (!yanit.ok && yanit.status !== 401) throw sunucuHatasi(yanit.status);
      bellektekiCsrf = null;
      const cikis = new URL(`${keycloakKoku}/logout`);
      cikis.searchParams.set('client_id', ayar.istemciKimligi);
      cikis.searchParams.set('post_logout_redirect_uri', donusAdresi());
      konum.git(cikis.href);
    },

    csrfBelirteci: () => bellektekiCsrf ?? sayfadakiCsrf(),
  };
}
