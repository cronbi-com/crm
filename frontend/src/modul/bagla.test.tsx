import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { istemciOlustur } from '@/baglanti/api/istemci';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { Oturum } from '@/baglanti/oturum';
import { ornekOturum } from '@/test/sahteOturum';
import { KLAVYE_OZNITELIGI } from '@/tasarim/odak';
import { KAPSAM_AYLARI } from '@/uygulama/hooks/useKapsam';
import { crmModulunuBagla } from './bagla';
import type { BaglamaSecenekleri } from './bagla';
import type { CrmModuluBaglantisi } from './secenekler';
import { sahteKopru } from './test/sahteKopru';

const BEKLEME = { timeout: 15_000 };
const KISI_ADI = 'Selin Akın';
const SUREN_ISLER = 'Süren işler';
const baglantilar: CrmModuluBaglantisi[] = [];

function oge(): HTMLElement {
  const kap = document.createElement('div');
  document.body.append(kap);
  return kap;
}

async function bagla(kap: HTMLElement, secenekler: BaglamaSecenekleri) {
  let modul: CrmModuluBaglantisi | undefined;
  await act(async () => {
    modul = crmModulunuBagla(kap, secenekler);
    baglantilar.push(modul);
    await modul.hazir;
  });
  if (!modul) throw new Error('Modül bağlanamadı.');
  return modul;
}

afterEach(() => {
  act(() => {
    for (const b of baglantilar.splice(0)) b.kaldir();
  });
  document.body.replaceChildren();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('crmModulunuBagla', () => {
  it('aday listesini, örnek veri şeridini ve ekran adını ev sahibinin kabuğu olmadan çizer', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    const basliklar: string[] = [];
    await bagla(kap, {
      tabanYol: '/panel/crm',
      ornekVeri: true,
      gezinme: s.kopru,
      baslikDegisince: (baslik) => basliklar.push(baslik),
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME),
    ).toBeInTheDocument();
    expect(screen.getByText(/Bu ekranda örnek veri var/)).toBeInTheDocument();
    expect(basliklar).toContain('Adaylarım');
    // Uygulamanın kabuğu ve menüsü modülde yoktur.
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(kap.querySelector('main')).toBeNull();
    expect(kap).toHaveClass('sp-crm-modulu');
    expect(document.querySelector('body > .sp-crm-modulu-katman')).not.toBeNull();
  });

  it('kişi sayfası açılırken izinleri ve kişiyi oturum yanıtını beklemeden bir kez ister', async () => {
    const istekler: string[] = [];
    vi.stubGlobal('fetch', async (istek: Request) => {
      const yol = new URL(istek.url).pathname.replace(/^.*\/api\/v1/, '');
      istekler.push(yol);
      const { ornekYanit } = await import('./crmMock');
      return (await ornekYanit(istek)) ?? new Response(null, { status: 404 });
    });
    let oturumuAc: (oturum: Oturum) => void = () => undefined;
    const s = sahteKopru('/panel/crm/kisiler/KSI-0001', { kendiliginden: true });
    await bagla(oge(), {
      tabanYol: '/panel/crm',
      gezinme: s.kopru,
      oturum: () => new Promise<Oturum>((coz) => (oturumuAc = coz)),
    });
    await vi.waitFor(
      () =>
        expect(istekler).toEqual(expect.arrayContaining(['/crm/izinler', '/crm/kisiler/KSI-0001'])),
      BEKLEME,
    );
    act(() => oturumuAc(ornekOturum('sahip')));
    await screen.findByRole('heading', { level: 2, name: KISI_ADI }, BEKLEME);
    expect(istekler.filter((yol) => yol === '/crm/kisiler/KSI-0001')).toHaveLength(1);
    expect(istekler.filter((yol) => yol === '/crm/izinler')).toHaveLength(1);
  });

  it('modülün kökünde aday listesine gider ve adresi ev sahibinden ister', async () => {
    const s = sahteKopru('/panel/crm', { kendiliginden: true });
    await bagla(oge(), { tabanYol: '/panel/crm', ornekVeri: true, gezinme: s.kopru });

    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);
    expect(s.istekler[0]).toEqual({ adres: '/panel/crm/adaylar', degistir: true });
  });

  it('modülde olmayan adreste "Sayfa bulunamadı" der', async () => {
    const s = sahteKopru('/panel/crm/olmayan-sayfa', { kendiliginden: true });
    await bagla(oge(), { tabanYol: '/panel/crm', ornekVeri: true, gezinme: s.kopru });
    expect(await screen.findByText('Sayfa bulunamadı', undefined, BEKLEME)).toBeInTheDocument();
  });

  it('oturum kapalıysa bunu söyler ve ev sahibine haber verir', async () => {
    const oturumKapaninca = vi.fn();
    const s = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    await bagla(oge(), {
      tabanYol: '/panel/crm',
      gezinme: s.kopru,
      oturum: () => null,
      oturumKapaninca,
    });
    expect(await screen.findByText('Oturumunuz kapandı', undefined, BEKLEME)).toBeInTheDocument();
    expect(oturumKapaninca).toHaveBeenCalled();
  });

  it('ev sahibi karanlıksa modülün kökü ve açılır pencere katmanı karanlık temayla açılır', async () => {
    document.documentElement.classList.add('dark');
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    const modul = await bagla(kap, { tabanYol: '/panel/crm', ornekVeri: true, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);
    const katman = document.querySelector<HTMLElement>('body > .sp-crm-modulu-katman');
    expect(kap).toHaveAttribute('data-sp-tema', 'karanlik');
    expect(katman).toHaveAttribute('data-sp-tema', 'karanlik');
    expect(kap.style.colorScheme).toBe('dark');
    // Tema ev sahibinin sayfasına yazılmaz. Yalnız modülün iki öğesi değişir.
    expect(document.documentElement).not.toHaveAttribute('data-sp-tema');

    // Ev sahibi temayı değiştirir. Modül yeniden yüklenmeden izler.
    await act(async () => {
      document.documentElement.classList.remove('dark');
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(kap).toHaveAttribute('data-sp-tema', 'aydinlik'));
    expect(katman).toHaveAttribute('data-sp-tema', 'aydinlik');
    await act(async () => {
      document.documentElement.classList.add('dark');
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(katman).toHaveAttribute('data-sp-tema', 'karanlik'));

    act(() => modul.kaldir());
    expect(kap).not.toHaveAttribute('data-sp-tema');
    expect(kap.style.colorScheme).toBe('');
    document.documentElement.classList.remove('dark');
  });

  it('kaldırılınca ekranı, kök sınıfı, katmanı, köprü kaydını ve getiriciyi bırakır', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    const modul = await bagla(kap, { tabanYol: '/panel/crm', ornekVeri: true, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);
    expect(s.dinleyiciSayisi()).toBe(1);

    act(() => modul.kaldir());

    expect(kap).toBeEmptyDOMElement();
    expect(kap).not.toHaveClass('sp-crm-modulu');
    expect(document.querySelector('.sp-crm-modulu-katman')).toBeNull();
    expect(s.dinleyiciSayisi()).toBe(0);
    expect(document.documentElement.hasAttribute(KLAVYE_OZNITELIGI)).toBe(false);

    // Getirici bırakıldı. İstek yeniden tarayıcının fetch işlevine gider, örnek veri yanıtlamaz.
    const tarayici = vi.fn(() => Promise.resolve(new Response('{"kaynak":"ag"}')));
    vi.stubGlobal('fetch', tarayici);
    await istemciOlustur('http://localhost/api/v1').GET('/oturum');
    expect(tarayici).toHaveBeenCalledTimes(1);

    // İkinci kez kaldırmak hata vermez.
    expect(() => modul.kaldir()).not.toThrow();
  });

  it('kurulum sürerken kaldırılırsa hiçbir şey çizmez ve kurulum askıda kalmaz', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar');
    const modul = crmModulunuBagla(kap, {
      tabanYol: '/panel/crm',
      ornekVeri: true,
      gezinme: s.kopru,
      stilAdresi: '/olmayan/crm-modulu.css',
    });
    modul.kaldir();
    await expect(modul.hazir).resolves.toBeUndefined();
    expect(kap).toBeEmptyDOMElement();
    expect(kap).not.toHaveClass('sp-crm-modulu');
    expect(document.querySelector('link[data-sp-crm-modulu]')).toBeNull();
    expect(s.dinleyiciSayisi()).toBe(0);
  });

  it('ikinci kez bağlanınca ilk modülü kaldırır', async () => {
    const ilkKap = oge();
    const ilk = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    await bagla(ilkKap, { tabanYol: '/panel/crm', ornekVeri: true, gezinme: ilk.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);

    const ikinci = sahteKopru('/panel/crm/gorevler', { kendiliginden: true });
    await bagla(oge(), { tabanYol: '/panel/crm', ornekVeri: true, gezinme: ikinci.kopru });

    expect(ilkKap).toBeEmptyDOMElement();
    expect(ilk.dinleyiciSayisi()).toBe(0);
    expect(document.querySelectorAll('.sp-crm-modulu-katman')).toHaveLength(1);
  });

  it('örnek verisiz derlemede örnek veri istenirse açık bir hata verir ve iz bırakmaz', async () => {
    vi.stubEnv('VITE_ORNEK_VERI', 'kapali');
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar');
    const modul = crmModulunuBagla(kap, {
      tabanYol: '/panel/crm',
      ornekVeri: true,
      gezinme: s.kopru,
    });
    await expect(modul.hazir).rejects.toThrow('Bu derlemede örnek veri yok');
    expect(kap).toBeEmptyDOMElement();
    expect(kap).not.toHaveClass('sp-crm-modulu');
    expect(s.dinleyiciSayisi()).toBe(0);
  });
});

describe('crmModulunuBagla: ortaklık kökü', () => {
  const IKI_KOK = { tabanYol: '/panel/crm', ortaklikYolu: '/panel/ortaklik', ornekVeri: true };

  function baglantiEkle(kap: HTMLElement, adres: string, oznitelik: Record<string, string> = {}) {
    const baglanti = document.createElement('a');
    baglanti.href = adres;
    baglanti.textContent = adres;
    for (const [ad, deger] of Object.entries(oznitelik)) baglanti.setAttribute(ad, deger);
    kap.append(baglanti);
    return baglanti;
  }

  function tikla(oge: HTMLElement): MouseEvent {
    const olay = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      oge.dispatchEvent(olay);
    });
    return olay;
  }

  it('hakediş ekranını ortaklık kökünde, kabuk olmadan çizer', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    const basliklar: string[] = [];
    await bagla(kap, {
      ...IKI_KOK,
      gezinme: s.kopru,
      baslikDegisince: (baslik) => basliklar.push(baslik),
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME),
    ).toBeInTheDocument();
    expect(basliklar).toContain('Aylar');
    // Uygulamanın kabuğu burada da yoktur: menü, çıkış düğmesi ve ana içerik öğesi çizilmez.
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(kap.querySelector('main')).toBeNull();
    expect(screen.queryByRole('button', { name: /Çıkış/ })).not.toBeInTheDocument();
  });

  it('AI düğmesi menüsünü modülün katmanında açar', async () => {
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    await bagla(oge(), { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME);
    const dugme = await vi.waitFor(() => {
      const ilk = document.querySelector<HTMLElement>('[data-katalog="ai-dugmesi"]');
      if (!ilk) throw new Error('AI düğmesi yok');
      return ilk;
    }, BEKLEME);
    await vi.waitFor(() => {
      if (dugme.getAttribute('aria-expanded') !== 'true') act(() => dugme.click());
      expect(dugme).toHaveAttribute('aria-expanded', 'true');
    }, BEKLEME);
    // Modülün biçimleri yalnız modülün içinde ve katmanında geçerlidir. Çubuk bu yüzden katmandadır.
    const menu = await screen.findByRole('toolbar', undefined, BEKLEME);
    expect(menu.closest('.sp-crm-modulu-katman')).not.toBeNull();
  });

  it('süren işler şeridini yönetim ekranında çizer, satış takibi ekranında çizmez', async () => {
    const s = sahteKopru('/panel/ortaklik/yonetim/kararlar', { kendiliginden: true });
    await bagla(oge(), { ...IKI_KOK, gezinme: s.kopru });
    expect(
      await screen.findByRole('heading', { level: 2, name: SUREN_ISLER }, BEKLEME),
    ).toBeInTheDocument();

    act(() => s.yaz('/panel/crm/adaylar'));
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);
    expect(screen.queryByRole('heading', { level: 2, name: SUREN_ISLER })).not.toBeInTheDocument();
  });

  it('ortaklık kökünün kendisi "Bugün" ekranıdır', async () => {
    const s = sahteKopru('/panel/ortaklik', { kendiliginden: true });
    const basliklar: string[] = [];
    await bagla(oge(), {
      ...IKI_KOK,
      gezinme: s.kopru,
      baslikDegisince: (baslik) => basliklar.push(baslik),
    });
    await vi.waitFor(() => expect(basliklar).toContain('Bugün'), BEKLEME);
    // Kök adres yönlendirme istemez. Adres olduğu gibi kalır.
    expect(s.istekler).toEqual([]);
  });

  it('satış takibi kökü iki köklü kurulumda da eskisi gibi çalışır', async () => {
    const s = sahteKopru('/panel/crm', { kendiliginden: true });
    await bagla(oge(), { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);
    expect(s.istekler[0]).toEqual({ adres: '/panel/crm/adaylar', degistir: true });
  });

  it('düz bağlantıdaki iç adresi doğru kökte, köprüden açar', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    await bagla(kap, { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME);

    // Ortaklık ekranından satış takibi kaydına.
    const adaya = tikla(baglantiEkle(kap, '/crm/adaylar/ADY-0001?sekme=notlar'));
    expect(adaya.defaultPrevented).toBe(true);
    expect(s.istekler.at(-1)).toEqual({
      adres: '/panel/crm/adaylar/ADY-0001?sekme=notlar',
      degistir: false,
    });

    // Sunucunun verdiği kaynak adresi: ortaklık kökünde açılır.
    const aya = tikla(baglantiEkle(kap, '/hakedis/2026-11'));
    expect(aya.defaultPrevented).toBe(true);
    expect(s.istekler.at(-1)).toEqual({
      adres: '/panel/ortaklik/hakedis/2026-11',
      degistir: false,
    });
  });

  it('düz bağlantının adresini dokunulunca ev sahibinin köküne çevirir', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    await bagla(kap, { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME);

    // Yeni sekmede açma ve adresi kopyalama tıklama olayı üretmez. Adres önceden doğru olmalı.
    const aya = baglantiEkle(kap, '/hakedis/2026-11?satir=3');
    aya.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(aya.getAttribute('href')).toBe('/panel/ortaklik/hakedis/2026-11?satir=3');

    const adaya = baglantiEkle(kap, '/crm/adaylar/ADY-0001');
    adaya.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(adaya.getAttribute('href')).toBe('/panel/crm/adaylar/ADY-0001');

    // Kökün altındaki adres, dış adres ve modülün dışındaki bağlantı değişmez.
    const hazir = baglantiEkle(kap, '/panel/crm/adaylar');
    const dis = baglantiEkle(kap, 'https://baska.ornek.test/hakedis');
    const evSahibinin = baglantiEkle(document.body, '/hakedis/2026-11');
    for (const baglanti of [hazir, dis, evSahibinin]) {
      baglanti.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    }
    expect(hazir.getAttribute('href')).toBe('/panel/crm/adaylar');
    expect(dis.getAttribute('href')).toBe('https://baska.ornek.test/hakedis');
    expect(evSahibinin.getAttribute('href')).toBe('/hakedis/2026-11');
  });

  it('düz bağlantının adresini fare üstüne gelince ev sahibinin köküne çevirir', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    await bagla(kap, { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME);

    // Tarayıcı, fare bağlantının üstündeyken adresi durum çubuğunda gösterir. Adres basmadan önce doğru olmalı.
    const aya = baglantiEkle(kap, '/hakedis/2026-11');
    aya.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(aya.getAttribute('href')).toBe('/panel/ortaklik/hakedis/2026-11');

    const talebe = baglantiEkle(kap, '/crm/destek/TLP-0003');
    talebe.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(talebe.getAttribute('href')).toBe('/panel/crm/destek/TLP-0003');

    // Modülün dışındaki bağlantı ev sahibinindir. Sunucunun dosya adresi sayfa değildir.
    const evSahibinin = baglantiEkle(document.body, '/hakedis/2026-11');
    const dosya = baglantiEkle(kap, '/files/ozet.pdf');
    for (const baglanti of [evSahibinin, dosya]) {
      baglanti.dispatchEvent(new Event('pointerover', { bubbles: true }));
    }
    expect(evSahibinin.getAttribute('href')).toBe('/hakedis/2026-11');
    expect(dosya.getAttribute('href')).toBe('/files/ozet.pdf');
  });

  it('dış bağlantıya, yeni sekmeye ve indirmeye karışmaz', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/ortaklik/hakedis', { kendiliginden: true });
    await bagla(kap, { ...IKI_KOK, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' }, BEKLEME);
    const once = s.istekler.length;
    // jsdom gezinmeyi uygulamaz. Olay yalnız işaretlenmiş mi diye bakılır.
    const durdur = (olay: Event) => olay.preventDefault();
    document.addEventListener('click', durdur);
    try {
      tikla(baglantiEkle(kap, 'https://baska.ornek.test/hakedis'));
      tikla(baglantiEkle(kap, '/hakedis/2026-11', { target: '_blank' }));
      tikla(baglantiEkle(kap, '/belgeler/ozet.pdf', { download: '' }));
      tikla(baglantiEkle(kap, 'mailto:destek@ornek.test'));
      // Sunucunun dosya ve API adresleri sayfa değildir. Tarayıcı açar ya da indirir.
      const dosya = baglantiEkle(kap, '/files/ozet.pdf');
      dosya.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      tikla(dosya);
      expect(dosya.getAttribute('href')).toBe('/files/ozet.pdf');
      tikla(baglantiEkle(kap, '/private/files/sozlesme.pdf'));
      tikla(baglantiEkle(kap, '/api/method/sales_partner_core.rest.yonlendir?yol=belgeler/1'));
      // Modülün dışındaki bağlantı ev sahibinindir.
      tikla(baglantiEkle(document.body, '/hakedis/2026-11'));
    } finally {
      document.removeEventListener('click', durdur);
    }
    expect(s.istekler).toHaveLength(once);
  });

  it('ay kapanışı adresi aysız açılırsa güncel aya gider', async () => {
    const s = sahteKopru('/panel/ortaklik/yonetim/ay-kapanisi', { kendiliginden: true });
    await bagla(oge(), { ...IKI_KOK, gezinme: s.kopru });
    await vi.waitFor(
      () =>
        expect(s.istekler[0]).toEqual({
          adres: `/panel/ortaklik/yonetim/ay-kapanisi/${KAPSAM_AYLARI[0]}`,
          degistir: true,
        }),
      BEKLEME,
    );
  });

  it('giriş ekranı modülde yoktur', async () => {
    const s = sahteKopru('/panel/ortaklik/giris', { kendiliginden: true });
    await bagla(oge(), { ...IKI_KOK, gezinme: s.kopru });
    expect(await screen.findByText('Sayfa bulunamadı', undefined, BEKLEME)).toBeInTheDocument();
  });

  it('ortaklık kökü verilmezse ortaklık adresi satış takibi kökünde kalır ve bulunamaz', async () => {
    const kap = oge();
    const s = sahteKopru('/panel/crm/adaylar', { kendiliginden: true });
    await bagla(kap, { tabanYol: '/panel/crm', ornekVeri: true, gezinme: s.kopru });
    await screen.findByRole('heading', { level: 1, name: 'Adaylarım' }, BEKLEME);

    tikla(baglantiEkle(kap, '/hakedis/2026-11'));
    expect(s.istekler.at(-1)).toEqual({ adres: '/panel/crm/hakedis/2026-11', degistir: false });
    expect(await screen.findByText('Sayfa bulunamadı', undefined, BEKLEME)).toBeInTheDocument();
  });
});
