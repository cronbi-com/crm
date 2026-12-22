import { QueryClient } from '@tanstack/react-query';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ORNEK_KEYCLOAK,
  ornekKimlikSaglayicisi,
  ornekOturumuSifirla,
} from '@/baglanti/api/mock/oturum';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { donusAdresiniAl } from '../donusAdresi';
import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import { OturumHatasi, OTURUM_HATA_KODLARI } from '../port';
import { keycloakOturumUyarlayicisi, type KonumPortu } from './keycloak';

const KOKEN = 'http://localhost:3000';

type SahteKonum = KonumPortu & { gidilen: string | null; yerine: string | null; simdi: string };

function sahteKonum(baslangic: string): SahteKonum {
  const konum: SahteKonum = {
    simdi: `${KOKEN}${baslangic}`,
    gidilen: null,
    yerine: null,
    adres: () => konum.simdi,
    git: (adres) => {
      konum.gidilen = adres;
    },
    adresiDegistir: (adres) => {
      konum.yerine = adres;
      konum.simdi = `${KOKEN}${adres}`;
    },
  };
  return konum;
}

function portKur(konum: SahteKonum) {
  return keycloakOturumUyarlayicisi({
    ayar: ORNEK_KEYCLOAK,
    tabanAdres: `${KOKEN}/api/v1`,
    frappeAdresi: KOKEN,
    konum,
  });
}

/** girisYap sayfadan ayrılır ve hiç bitmez. Yönlendirme çağrısını bekler. */
async function yonlendirmeyiBekle(konum: SahteKonum): Promise<URL> {
  for (let i = 0; i < 50 && !konum.gidilen; i += 1) {
    await new Promise((coz) => setTimeout(coz, 0));
  }
  if (!konum.gidilen) throw new Error('Yönlendirme olmadı.');
  return new URL(konum.gidilen);
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekOturumuSifirla();
  window.sessionStorage.clear();
});
afterAll(() => sunucu.close());

describe('keycloakOturumUyarlayicisi without configuration', () => {
  const port = keycloakOturumUyarlayicisi({ ayar: null });

  it.each([
    ['mevcutOturum', () => port.mevcutOturum()],
    ['girisYap', () => port.girisYap({ eposta: 'a@ornek.test', parola: '' })],
    ['cikisYap', () => port.cikisYap()],
  ])('%s says it is not ready yet', async (_ad, cagir) => {
    const hata = await cagir().catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(OturumHatasi);
    expect((hata as OturumHatasi).kod).toBe(OTURUM_HATA_KODLARI.hazirDegil);
  });

  it('has no CSRF token', () => {
    expect(port.csrfBelirteci()).toBeNull();
  });
});

describe('keycloakOturumUyarlayicisi: Authorization Code + PKCE', () => {
  it('sends the browser to Keycloak with an S256 code challenge', async () => {
    const konum = sahteKonum('/hakedis/2026-11');
    void portKur(konum).girisYap({ eposta: 'murat@ornek.test', parola: 'yok-sayilir' });
    const adres = await yonlendirmeyiBekle(konum);

    expect(`${adres.origin}${adres.pathname}`).toBe(
      `${ORNEK_KEYCLOAK.saglayiciAdresi}/protocol/openid-connect/auth`,
    );
    const p = adres.searchParams;
    expect(p.get('response_type')).toBe('code');
    expect(p.get('client_id')).toBe(ORNEK_KEYCLOAK.istemciKimligi);
    expect(p.get('redirect_uri')).toBe(`${KOKEN}/giris`);
    expect(p.get('scope')?.split(' ')).toContain('openid');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(p.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get('state')).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(p.get('nonce')).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(p.get('login_hint')).toBe('murat@ornek.test');
    expect(adres.href).not.toContain('yok-sayilir');
  });

  it('uses a fresh state and verifier for every attempt', async () => {
    const birinci = sahteKonum('/');
    void portKur(birinci).girisYap({ eposta: '', parola: '' });
    const a = await yonlendirmeyiBekle(birinci);
    const ikinci = sahteKonum('/');
    void portKur(ikinci).girisYap({ eposta: '', parola: '' });
    const b = await yonlendirmeyiBekle(ikinci);
    expect(a.searchParams.get('state')).not.toBe(b.searchParams.get('state'));
    expect(a.searchParams.get('code_challenge')).not.toBe(b.searchParams.get('code_challenge'));
    expect(a.searchParams.has('login_hint')).toBe(false);
  });

  it('completes the callback: Frappe exchanges the code and opens its own session', async () => {
    const konum = sahteKonum('/hakedis/2026-11?tur=cozum-ortagi');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);

    const saglayici = ornekKimlikSaglayicisi();
    konum.simdi = saglayici.yetkilendir(yetki.href, 'murat@ornek.test');
    expect(new URL(konum.simdi).searchParams.has('code')).toBe(true);

    const oturum = await port.mevcutOturum();
    expect(oturum?.aktifRol).toBe('sahip');
    expect(oturum?.kullanici.eposta).toBe('murat@ornek.test');
    // Kod adresten silinir. Yenileme aynı kodu ikinci kez göndermez.
    expect(konum.yerine).toBe('/giris');
    // Giriş sayfası kullanıcıyı başladığı sayfaya geri götürür.
    expect(donusAdresiniAl()).toBe('/hakedis/2026-11?tur=cozum-ortagi');
    // Belirteçler tarayıcıya gelmez. Yalnız Frappe CSRF belirteci bellekte durur.
    expect(port.csrfBelirteci()).toMatch(/\S/);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toMatch(/dogrulayici|verifier/);

    // Sonraki okumada oturum Frappe oturumundan gelir.
    await expect(port.mevcutOturum()).resolves.toEqual(oturum);
  });

  it('rejects a callback whose state does not match', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    const donus = new URL(ornekKimlikSaglayicisi().yetkilendir(yetki.href, 'murat@ornek.test'));
    donus.searchParams.set('state', 'baska-bir-durum-degeri-1234');
    konum.simdi = donus.href;
    const hata = await port.mevcutOturum().catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.kimlikDogrulanamadi);
    expect(konum.yerine).toBe('/giris');
  });

  it('keeps the callback error when the session query retries', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    const donus = new URL(ornekKimlikSaglayicisi().yetkilendir(yetki.href, 'murat@ornek.test'));
    donus.searchParams.set('state', 'baska-bir-durum-degeri-1234');
    konum.simdi = donus.href;
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0 } } });
    const hata = await istemci
      .fetchQuery({ queryKey: ['oturum'], queryFn: () => port.mevcutOturum() })
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.kimlikDogrulanamadi);
  });

  it('says the account is not registered when Frappe has no such user', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    konum.simdi = ornekKimlikSaglayicisi().yetkilendir(yetki.href, 'yabanci@ornek.test');
    const hata = await port.mevcutOturum().catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.hesapYok);
  });

  it('rejects a callback that arrives without a started login', async () => {
    const konum = sahteKonum('/giris?code=abc&state=def');
    const hata = await portKur(konum)
      .mevcutOturum()
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.kimlikDogrulanamadi);
  });

  it('fails when the code verifier does not match the challenge (PKCE)', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    // Saldırgan aynı kodu başka bir doğrulayıcıyla kullanmak ister.
    const sahteYetki = new URL(yetki.href);
    sahteYetki.searchParams.set('code_challenge', 'A'.repeat(43));
    konum.simdi = ornekKimlikSaglayicisi().yetkilendir(sahteYetki.href, 'murat@ornek.test');
    const hata = await port.mevcutOturum().catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.kimlikDogrulanamadi);
  });

  it('turns an error from Keycloak into a plain error', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    const donus = new URL(`${KOKEN}/giris`);
    donus.searchParams.set('error', 'access_denied');
    donus.searchParams.set('state', yetki.searchParams.get('state') ?? '');
    konum.simdi = donus.href;
    const hata = await port.mevcutOturum().catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.kimlikDogrulanamadi);
  });

  it('logs out of Frappe first, then sends the browser to the Keycloak logout page', async () => {
    const konum = sahteKonum('/');
    const port = portKur(konum);
    void port.girisYap({ eposta: '', parola: '' });
    const yetki = await yonlendirmeyiBekle(konum);
    konum.simdi = ornekKimlikSaglayicisi().yetkilendir(yetki.href, 'murat@ornek.test');
    await port.mevcutOturum();
    konum.gidilen = null;

    await port.cikisYap();
    expect(port.csrfBelirteci()).toBeNull();
    await expect(port.mevcutOturum()).resolves.toBeNull();
    const cikis = new URL(konum.gidilen ?? '');
    expect(`${cikis.origin}${cikis.pathname}`).toBe(
      `${ORNEK_KEYCLOAK.saglayiciAdresi}/protocol/openid-connect/logout`,
    );
    expect(cikis.searchParams.get('client_id')).toBe(ORNEK_KEYCLOAK.istemciKimligi);
    expect(cikis.searchParams.get('post_logout_redirect_uri')).toBe(`${KOKEN}/giris`);
  });
});
