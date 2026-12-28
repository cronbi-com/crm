import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KonumPortu } from './ortak';

const FRAPPE = 'https://crm.ornek.test';
let simdi: string;
let gidilen: string | null;
let profil: Record<string, unknown>;
let istekler: Array<{ yol: string; govde: string }>;
const konum: KonumPortu = {
  adres: () => simdi,
  git: (adres) => {
    gidilen = adres;
  },
  adresiDegistir: (yol) => {
    simdi = new URL(yol, simdi).href;
  },
};
const json = (govde: unknown, durum = 200) =>
  new Response(JSON.stringify(govde), { status: durum });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_FRAPPE_ADRESI', FRAPPE);
  vi.stubEnv('VITE_FRAPPE_ISTEMCI', 'istemci');
  simdi = 'https://ekran.ornek.test/giris';
  gidilen = null;
  istekler = [];
  profil = { email: 'a@ornek.test', name: 'Ayşe', roles: ['Sales User'] };
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
      const yol = new URL(String(girdi)).pathname.split('.').at(-1) ?? '';
      istekler.push({ yol, govde: String(secenek?.body ?? '') });
      if (yol === 'get_token') {
        return Promise.resolve(json({ access_token: 'e', refresh_token: 'y', expires_in: 3600 }));
      }
      return Promise.resolve(json(yol === 'openid_profile' ? profil : {}));
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const kur = async () => (await import('./frappeOAuth')).frappeOAuthUyarlayicisi(konum);

async function girisiBaslat() {
  sessionStorage.setItem('sp-donus-adresi', '/crm/firsatlar?gorunum=pano');
  void (await kur()).girisYap({ eposta: '', parola: '' });
  await vi.waitFor(() => expect(gidilen).not.toBeNull());
  return new URL(String(gidilen));
}

describe('Frappe OAuth girişi', () => {
  it('PKCE ile gider, kodu bir kez kullanır ve kalınan sayfaya döner', async () => {
    const yetki = await girisiBaslat();
    expect(yetki.origin).toBe(FRAPPE);
    expect(yetki.search).toContain('scope=all%20openid');
    expect(yetki.searchParams.get('code_challenge_method')).toBe('S256');
    expect(yetki.searchParams.get('redirect_uri')).toBe('https://ekran.ornek.test/giris');
    simdi = `https://ekran.ornek.test/giris?code=k&state=${yetki.searchParams.get('state') ?? ''}`;
    const oturum = await (await kur()).mevcutOturum();
    expect(oturum).toMatchObject({ aktifRol: 'operasyon', proje: 'segika' });
    expect(simdi).toBe('https://ekran.ornek.test/crm/firsatlar?gorunum=pano');
    expect(istekler[0]?.govde).toContain('code_verifier=');
  });

  it('durum bilgisi uymayan dönüşü kabul etmez', async () => {
    await girisiBaslat();
    simdi = 'https://ekran.ornek.test/giris?code=k&state=yanlis';
    await expect((await kur()).mevcutOturum()).rejects.toThrow('Giriş doğrulanamadı');
    expect(istekler).toEqual([]);
    expect(simdi).toBe('https://ekran.ornek.test/giris');
  });

  it('CRM rolü olmayan hesabı almaz ve belirteci iptal eder', async () => {
    profil = { ...profil, roles: ['Employee'] };
    const yetki = await girisiBaslat();
    simdi = `https://ekran.ornek.test/giris?code=k&state=${yetki.searchParams.get('state') ?? ''}`;
    await expect((await kur()).mevcutOturum()).rejects.toThrow('CRM izni yok');
    expect(istekler.at(-1)?.yol).toBe('revoke_token');
    expect(sessionStorage.getItem('sp-frappe-belirtec')).toBeNull();
  });

  it('belirteç yoksa oturum kapalıdır', async () => {
    await expect((await kur()).mevcutOturum()).resolves.toBeNull();
    expect(istekler).toEqual([]);
  });
});

describe('Frappe OAuth çıkışı', () => {
  const EKRAN = 'https://ekran.ornek.test/giris';
  const TAMAMLA = `${FRAPPE}/api/method/sales_partner_core.cikis.tamamla`;
  const MURAT = {
    kullanici: { ad: 'Murat', eposta: 'm@ornek.test' },
    roller: ['sahip' as const],
    aktifRol: 'sahip' as const,
    ortakKodu: null,
    proje: 'segika',
  };
  const cikisli = async () =>
    (await import('./frappeOAuth')).frappeOAuthUyarlayicisi(
      konum,
      () => Promise.resolve(MURAT),
      true,
    );
  const belirtecKoy = () =>
    sessionStorage.setItem(
      'sp-frappe-belirtec',
      JSON.stringify({ erisim: 'e', yenileme: 'y', bitis: Date.now() + 3_600_000 }),
    );
  const belirtec = () => sessionStorage.getItem('sp-frappe-belirtec');
  const yanitla = (yanit: () => Response | Promise<Response>) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve().then(yanit)),
    );

  beforeEach(() => {
    localStorage.clear();
    belirtecKoy();
  });

  it('sunucudan bilet alır, belirteci siler ve tarayıcıyı çıkış adresine götürür', async () => {
    yanitla(() => json({ bilet: 'b1' }));
    const port = await cikisli();
    await port.cikisYap();
    expect(belirtec()).toBeNull();
    // Cihazdaki kişisel bilgi silinene kadar sayfadan ayrılmaz.
    expect(gidilen).toBeNull();
    void port.cikistanSonra?.();
    const adres = new URL(String(gidilen));
    expect(`${adres.origin}${adres.pathname}`).toBe(TAMAMLA);
    expect(Object.fromEntries(adres.searchParams)).toEqual({
      istemci: 'istemci',
      donus: EKRAN,
      bilet: 'b1',
    });
  });

  it.each([
    ['istek yarıda kesilirse', () => Promise.reject(new TypeError('ağ')), 'oturum-sonuc-belirsiz'],
    [
      'sunucu zamanında yanıt vermezse',
      () => Promise.reject(new DOMException('süre', 'TimeoutError')),
      'oturum-sonuc-belirsiz',
    ],
    ['ara sunucu zaman aşımı verirse', () => json({}, 504), 'oturum-sonuc-belirsiz'],
    ['sunucu hata verirse', () => json({}, 502), 'oturum-sunucu-hatasi'],
  ])('%s çıkmış saymaz, belirteç kalır ve kişi yeniden dener', async (_, yanit, kod) => {
    yanitla(yanit);
    const port = await cikisli();
    await expect(port.cikisYap()).rejects.toMatchObject({ kod });
    expect(belirtec()).not.toBeNull();
    expect(gidilen).toBeNull();
    yanitla(() => json({ bilet: 'b2' }));
    await port.cikisYap();
    void port.cikistanSonra?.();
    expect(gidilen).toContain('bilet=b2');
  });

  it('sunucu hata verince çıkışın izi kalır, oturum hâlâ açıksa sıradaki okuma onu siler', async () => {
    yanitla(() => json({}, 500));
    const port = await cikisli();
    await expect(port.cikisYap()).rejects.toThrow();
    expect(localStorage.getItem('sp-cikis-suruyor')).toBe('1');
    await port.mevcutOturum();
    expect(localStorage.getItem('sp-cikis-suruyor')).toBeNull();
  });

  it('internet yoksa istek göndermez ve bunu söyler', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const port = await cikisli();
    await expect(port.cikisYap()).rejects.toMatchObject({ kod: 'oturum-baglanti-yok' });
    expect(fetch).not.toHaveBeenCalled();
    expect([belirtec() === null, localStorage.getItem('sp-cikis-suruyor')]).toEqual([false, null]);
    vi.restoreAllMocks();
  });

  it('iz istekten önce yazılır, yanıt kaybolsa da çıkışın yarım kaldığı bilinir', async () => {
    let istekte: string | null = null;
    yanitla(() => {
      istekte = localStorage.getItem('sp-cikis-suruyor');
      throw new TypeError('yanıt kayboldu');
    });
    const port = await cikisli();
    await expect(port.cikisYap()).rejects.toThrow();
    expect(istekte).toBe('1');
    expect(port.cikisDurumu?.()).toBe('yarim');
  });

  it('yenilenen belirtecin eskisini çıkışta sunucuya bildirir', async () => {
    const govdeler: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((adres: RequestInfo | URL, secenek?: RequestInit) => {
        if (String(adres).includes('get_token')) {
          return Promise.resolve(json({ access_token: 'e2', refresh_token: 'y2', expires_in: 60 }));
        }
        govdeler.push(new TextDecoder().decode(secenek?.body as ArrayBuffer));
        return Promise.resolve(json({ bilet: 'b1' }));
      }),
    );
    sessionStorage.setItem(
      'sp-frappe-belirtec',
      JSON.stringify({ erisim: 'e', yenileme: 'y', bitis: 0 }),
    );
    await (await cikisli()).cikisYap();
    expect(govdeler.map((g) => JSON.parse(g) as unknown)).toEqual([{ eski_yenilemeler: ['y'] }]);
  });

  it('belirteç önceden ölmüşse yine sunucuya gider', async () => {
    yanitla(() => json({}, 401));
    const port = await cikisli();
    await port.cikisYap();
    void port.cikistanSonra?.();
    expect(gidilen).toContain(TAMAMLA);
    expect(gidilen).not.toContain('bilet=');
  });

  it('eski sunucuda çıkış ucu yoksa belirteci iptal eder ve sunucunun açık kaldığını bildirir', async () => {
    const gidenler: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((adres: RequestInfo | URL) => {
        gidenler.push(String(adres));
        return Promise.resolve(json({}, String(adres).includes('oauth2') ? 200 : 404));
      }),
    );
    const port = await cikisli();
    await port.cikisYap();
    await port.cikistanSonra?.();
    expect(gidenler.at(-1)).toContain('revoke_token');
    expect([belirtec(), gidilen]).toEqual([null, null]);
    expect(port.cikisDurumu?.()).toBe('sunucuda-acik');
    // Sunucudaki oturum açık kaldı. Sayfa yenilense de başka sekmede açılsa da uyarı durur.
    vi.resetModules();
    sessionStorage.clear();
    expect((await dondur('')).cikisDurumu?.()).toBe('sunucuda-acik');
  });

  it('eski sunucuda izni olmayan kişi olmayan adrese gönderilmez ve yeniden girebilir', async () => {
    const port = (await import('./frappeOAuth')).frappeOAuthUyarlayicisi(
      konum,
      () => Promise.resolve(null),
      true,
    );
    vi.stubGlobal(
      'fetch',
      vi.fn((adres: RequestInfo | URL) =>
        Promise.resolve(json({}, String(adres).includes('oauth2') ? 200 : 404)),
      ),
    );
    await expect(port.mevcutOturum()).rejects.toThrow('CRM izni yok');
    expect([port.cikisDurumu?.(), belirtec(), gidilen]).toEqual(['sunucuda-acik', null, null]);
    vi.resetModules();
    expect((await dondur('')).cikisDurumu?.()).toBe('sunucuda-acik');
  });

  async function dondur(ek: string) {
    simdi = `${EKRAN}${ek}`;
    return cikisli();
  }

  it('tamamlanan çıkışı bir kez bildirir ve adresi temizler', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    const port = await dondur('?cikis=tamam');
    expect(port.cikisDurumu?.()).toBe('tamam');
    expect(simdi).toBe(EKRAN);
    expect((await cikisli()).cikisDurumu?.()).toBeNull();
  });

  it('kişinin başlatmadığı çıkış dönüşünü yok sayar', async () => {
    for (const ek of ['?cikis=tamam', '?cikis=yarim#bilet=x', '?cikis=baska-hesap#bilet=x']) {
      const port = await dondur(ek);
      expect([port.cikisDurumu?.(), simdi, gidilen]).toEqual([null, EKRAN, null]);
    }
  });

  it('çıkış yarıda kalmışsa başka sayfadan gelen kişiye de söyler, giriş yapınca unutur', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    simdi = 'https://ekran.ornek.test/crm';
    const port = await cikisli();
    expect(port.cikisDurumu?.()).toBe('yarim');
    await port.mevcutOturum();
    expect(port.cikisDurumu?.()).toBeNull();
  });

  it('izni olmayan hesap açık kalırsa kişi o hesaptan çıkabilir', async () => {
    const port = (await import('./frappeOAuth')).frappeOAuthUyarlayicisi(
      konum,
      () => Promise.resolve(null),
      true,
    );
    yanitla(() => json({ bilet: 'b1', hesap: 'izinsiz' }));
    await expect(port.mevcutOturum()).rejects.toThrow('CRM izni yok');
    expect([port.cikisDurumu?.(), belirtec()]).toEqual(['izinsiz-hesap', null]);
    // Sayfa yenilense de neden ve çıkış yolu ekranda kalır.
    vi.resetModules();
    expect((await dondur('')).cikisDurumu?.()).toBe('izinsiz-hesap');
    await port.cikisiTamamla?.();
    expect(gidilen).toContain('bilet=b1');
  });

  it('başka hesap açıksa onu ancak kişi isterse kapatır', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    const port = await dondur('?cikis=baska-hesap#bilet=yeni');
    expect([port.cikisDurumu?.(), simdi, gidilen]).toEqual(['baska-hesap', EKRAN, null]);
    await port.cikisiTamamla?.();
    expect(gidilen).toContain('bilet=yeni');
  });

  it('başka hesap açıkken sayfa yenilense de başka sekmede açılsa da aynı şeyi söyler', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    await dondur('?cikis=baska-hesap#bilet=yeni&hesap=ayse');
    vi.resetModules();
    sessionStorage.clear();
    const port = await dondur('');
    expect(port.cikisDurumu?.()).toBe('baska-hesap');
    // Kişi o hesaptan çıkmayı seçti. Bilet kayboldu, sunucu yenisini verdi. Hesap aynıysa iş biter.
    await port.cikisiTamamla?.();
    expect(gidilen).not.toContain('bilet=');
    gidilen = null;
    await dondur('?cikis=yarim#bilet=b2&hesap=ayse');
    expect(gidilen).toContain('bilet=b2');
  });

  it.each(['yarim', 'baska-hesap'])(
    'kişi onayladıktan sonra araya başka hesap girerse yeniden sorar (%s)',
    async (sonuc) => {
      localStorage.setItem('sp-cikis-suruyor', '1');
      await dondur('?cikis=baska-hesap#bilet=x&hesap=ayse');
      await (await dondur('')).cikisiTamamla?.();
      gidilen = null;
      const port = await dondur(`?cikis=${sonuc}#bilet=y&hesap=bora`);
      expect([port.cikisDurumu?.(), gidilen]).toEqual(['baska-hesap', null]);
    },
  );

  it('kendi çıkışı yarım kalan kişi, açık hesap başkasınınsa önce sorulur', async () => {
    yanitla(() => json({ bilet: 'b1', hesap: 'murat' }));
    const ilk = await cikisli();
    await ilk.cikisYap();
    void ilk.cikistanSonra?.();
    vi.resetModules();
    const yarim = await dondur('');
    expect(yarim.cikisDurumu?.()).toBe('yarim');
    yanitla(() => json({}));
    await yarim.cikisiTamamla?.();
    gidilen = null;
    const port = await dondur('?cikis=yarim#bilet=y&hesap=ayse');
    expect([port.cikisDurumu?.(), gidilen]).toEqual(['baska-hesap', null]);
    await new Promise((coz) => setTimeout(coz, 30));
  });

  it('kimin hesabı olduğu bilinmiyorsa bunu söyler ve sormadan kapatmaz', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    await (await dondur('')).cikisiTamamla?.();
    gidilen = null;
    const port = await dondur('?cikis=yarim#bilet=y&hesap=ayse');
    expect([port.cikisDurumu?.(), gidilen]).toEqual(['acik-hesap', null]);
    vi.resetModules();
    expect((await dondur('')).cikisDurumu?.()).toBe('acik-hesap');
  });

  it('başka kişinin açık ekranı bu tarayıcıdaki çıkış bilgisini silmez', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    await dondur('?cikis=baska-hesap#bilet=x&hesap=ayse');
    await (await dondur('')).mevcutOturum();
    expect((await dondur('')).cikisDurumu?.()).toBe('baska-hesap');
  });

  it.each([
    ['internet yoksa', false, () => json({}), 'oturum-baglanti-yok'],
    [
      'sunucuya ulaşılamazsa',
      true,
      () => Promise.reject(new TypeError('ağ')),
      'oturum-baglanti-yok',
    ],
    ['sunucu bozuksa', true, () => json({}, 503), 'oturum-sunucu-hatasi'],
  ])('%s çıkışı tamamlamak için sayfadan ayrılmaz', async (_, cevrimici, yanit, kod) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(cevrimici);
    yanitla(yanit);
    localStorage.setItem('sp-cikis-suruyor', '1');
    const port = await dondur('?cikis=baska-hesap#bilet=x&hesap=ayse');
    await expect(port.cikisiTamamla?.()).rejects.toMatchObject({ kod });
    expect([gidilen, port.cikisDurumu?.()]).toEqual([null, 'baska-hesap']);
    vi.restoreAllMocks();
    yanitla(() => json({}));
    await port.cikisiTamamla?.();
    expect(gidilen).toContain('bilet=x');
  });

  it('belirteç yenilemesi hiç dönmezse çıkış süresinde biter, geç yanıt durumu bozmaz', async () => {
    vi.useFakeTimers();
    let coz: (yanit: Response) => void = () => undefined;
    const gidenler: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((adres: RequestInfo | URL, secenek?: RequestInit) => {
        gidenler.push(String(adres));
        if (secenek?.signal?.aborted) return Promise.reject(new DOMException('x', 'AbortError'));
        return new Promise<Response>((c) => (coz = c));
      }),
    );
    sessionStorage.setItem(
      'sp-frappe-belirtec',
      JSON.stringify({ erisim: 'e', yenileme: 'y', bitis: 0 }),
    );
    const port = await cikisli();
    const sonuc = port.cikisYap().catch((h: unknown) => h);
    await vi.advanceTimersByTimeAsync(15_000);
    vi.useRealTimers();
    expect(await sonuc).toMatchObject({ kod: 'oturum-sonuc-belirsiz' });
    expect(port.cikisDurumu?.()).toBe('yarim');
    // Geç gelen yenileme belirteci saklar. Süresi dolmuş çıkış isteği artık gitmez.
    coz(json({ access_token: 'e2', refresh_token: 'y2', expires_in: 3600 }));
    await vi.waitFor(() => expect(belirtec()).toContain('e2'));
    await new Promise((c) => setTimeout(c, 10));
    expect(gidilen).toBeNull();
    expect(gidenler.filter((g) => g.includes('cikis')).length).toBeLessThanOrEqual(1);
    // Kişi yeniden basınca çıkış biter.
    yanitla(() => json({ bilet: 'b9' }));
    await port.cikisYap();
    void port.cikistanSonra?.();
    expect(gidilen).toContain('bilet=b9');
    await new Promise((c) => setTimeout(c, 30));
  });

  it('silinen belirteç geç gelen yenilemeyle geri gelmez', async () => {
    let coz: (yanit: Response) => void = () => undefined;
    const gidenler: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((adres: RequestInfo | URL) => {
        gidenler.push(String(adres));
        if (String(adres).includes('revoke')) return Promise.resolve(json({}));
        return new Promise<Response>((c) => (coz = c));
      }),
    );
    const b = await import('../../frappe/belirtec');
    const yenilenen = b.erisimBelirteci(true);
    b.belirteciSil();
    coz(json({ access_token: 'e2', refresh_token: 'y2', expires_in: 3600 }));
    expect(await yenilenen).toBeNull();
    expect(belirtec()).toBeNull();
    // Kimsenin kullanmayacağı yeni belirteç sunucuda da kapanır.
    await vi.waitFor(() => expect(gidenler.at(-1)).toContain('revoke_token'));
  });

  it('yarım kalan çıkış sayfa yenilense de unutulmaz ve onaydan sonra kendiliğinden biter', async () => {
    localStorage.setItem('sp-cikis-suruyor', JSON.stringify({ kendi: 'murat' }));
    simdi = EKRAN;
    const port = await cikisli();
    expect(port.cikisDurumu?.()).toBe('yarim');
    await port.cikisiTamamla?.();
    expect(gidilen).not.toContain('bilet=');
    // Sunucu açık hesap için yeni bilet verdi. Hesap kişinin kendi hesabı, ikinci kez sorulmaz.
    gidilen = null;
    await dondur('?cikis=yarim#bilet=yeni&hesap=murat');
    expect(gidilen).toContain('bilet=yeni');
  });

  it('eski onay sonraki çıkışta başka hesabı sormadan kapatmaz', async () => {
    // Çıkış yarım kaldı, kişi onayladı ve çıkış bitti.
    localStorage.setItem('sp-cikis-suruyor', '1');
    simdi = EKRAN;
    await (await cikisli()).cikisiTamamla?.();
    expect((await dondur('?cikis=tamam')).cikisDurumu?.()).toBe('tamam');
    // Kişi yeniden girdi ve çıktı. Bu kez tarayıcıda başka hesap açık.
    belirtecKoy();
    vi.resetModules();
    yanitla(() => json({ bilet: 'b1' }));
    const port = await cikisli();
    await port.mevcutOturum();
    await port.cikisYap();
    void port.cikistanSonra?.();
    gidilen = null;
    const son = await dondur('?cikis=baska-hesap#bilet=yeni');
    expect([son.cikisDurumu?.(), gidilen]).toEqual(['baska-hesap', null]);
    // Çıkış iletisi öteki sekmelere gider. Sonraki test onu görmesin.
    await new Promise((coz) => setTimeout(coz, 30));
  });

  it('onay yalnız yarım çıkışı bitirir, araya giren başka hesabı kapatmaz', async () => {
    localStorage.setItem('sp-cikis-suruyor', '1');
    await (await dondur('?cikis=baska-hesap#bilet=x&hesap=ayse')).cikisiTamamla?.();
    gidilen = null;
    // Biletin süresi dolduysa sunucu "yarım" der. Kişi aynı hesabı onayladı, yeni bilet hemen kullanılır.
    await dondur('?cikis=yarim#bilet=y&hesap=ayse');
    expect(gidilen).toContain('bilet=y');
    await (await dondur('?cikis=baska-hesap#bilet=x&hesap=ayse')).cikisiTamamla?.();
    gidilen = null;
    await dondur('?cikis=baska-hesap#bilet=z&hesap=bora');
    expect(gidilen).toBeNull();
  });

  it('öteki sekmedeki aynı kişiyi de çıkarır, başka kişiye dokunmaz', async () => {
    yanitla(() => json({ bilet: 'b1' }));
    const port = await cikisli();
    await port.mevcutOturum();
    const kanal = new BroadcastChannel('sp-cikis');
    kanal.postMessage('baska@ornek.test');
    await new Promise((coz) => setTimeout(coz, 30));
    expect(belirtec()).not.toBeNull();
    kanal.postMessage('m@ornek.test');
    await vi.waitFor(() => expect(belirtec()).toBeNull());
    await vi.waitFor(() => expect(gidilen).toBe('/giris'));
    kanal.close();
  });
});
