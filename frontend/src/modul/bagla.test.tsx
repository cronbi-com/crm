import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { istemciOlustur } from '@/baglanti/api/istemci';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { KLAVYE_OZNITELIGI } from '@/tasarim/odak';
import { crmModulunuBagla } from './bagla';
import type { BaglamaSecenekleri } from './bagla';
import type { CrmModuluBaglantisi } from './secenekler';
import { sahteKopru } from './test/sahteKopru';

const BEKLEME = { timeout: 15_000 };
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
