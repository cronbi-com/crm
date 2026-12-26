import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bayta, cihazAdi, gercekTarayici } from './tarayici';

afterEach(() => vi.unstubAllGlobals());

describe('tarayıcı kapısı', () => {
  it('iPhone sekmesinde ana ekrana eklemeyi söyler, bilmeyen tarayıcıda yok der', () => {
    vi.stubGlobal('navigator', { standalone: false, serviceWorker: {} });
    expect(gercekTarayici.destek()).toBe('ana-ekran');
    vi.stubGlobal('navigator', {});
    expect(gercekTarayici.destek()).toBe('yok');
  });

  it('açık anahtarı baytlara çevirir', () => {
    expect([...bayta('_-8')]).toEqual([255, 239]);
  });

  it.each([
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile Safari/604.1',
      'iPhone, Safari',
    ],
    ['Mozilla/5.0 (Linux; Android 15) Chrome/131.0 Mobile Safari/537.36', 'Android, Chrome'],
    [
      'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0',
      'Windows bilgisayar, Edge',
    ],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', 'Mac, Safari'],
    ['başka', 'Cihaz'],
  ])('%s', (kimlik, ad) => expect(cihazAdi(kimlik)).toBe(ad));
});

/** Servis çalışanını kendi dünyasında çalıştırır ve olaylarını dinler. */
function servis(kok: string, pencereler: { url: string; focus: () => void }[] = []) {
  const dinleyiciler: Record<string, (olay: unknown) => void> = {};
  const goster = vi.fn(async () => undefined);
  const ac = vi.fn(async (adres: string) => adres);
  const adres = `https://panel.ornek.test/panel/crm-modul/anlik-servis.js?kok=${encodeURIComponent(kok)}`;
  runInNewContext(readFileSync('public/anlik-servis.js', 'utf8'), {
    URL,
    self: {
      location: { href: adres, origin: 'https://panel.ornek.test' },
      addEventListener: (ad: string, is: (olay: unknown) => void) => (dinleyiciler[ad] = is),
      registration: { showNotification: goster },
      clients: { matchAll: async () => pencereler, openWindow: ac },
      skipWaiting: vi.fn(),
    },
  });
  return {
    goster,
    async push(json: () => unknown) {
      let is: unknown;
      dinleyiciler.push?.({ data: { json }, waitUntil: (p: unknown) => (is = p) });
      await is;
    },
    async tikla(yol: unknown) {
      let is: unknown;
      const close = vi.fn();
      dinleyiciler.notificationclick?.({
        notification: { close, data: { yol } },
        waitUntil: (p: unknown) => (is = p),
      });
      await is;
      expect(close).toHaveBeenCalled();
      return ac.mock.calls.at(-1)?.[0];
    },
  };
}

describe('servis çalışanı', () => {
  it('bildirimi gösterir, içerik okunamazsa genel cümle yazar', async () => {
    const s = servis('/crm');
    await s.push(() => ({
      baslik: 'Yeni kayıt',
      metin: 'Kayıt size verildi.',
      etiket: 'e',
      yol: '/adaylar/A',
    }));
    expect(s.goster).toHaveBeenCalledWith(
      'Yeni kayıt',
      expect.objectContaining({ body: 'Kayıt size verildi.', tag: 'e' }),
    );
    await s.push(() => {
      throw new Error('bozuk');
    });
    expect(s.goster).toHaveBeenLastCalledWith('CRM bildirimi', expect.anything());
  });

  it('basınca kaydı panelin kendi kökünde açar', async () => {
    expect(await servis('/panel/crm').tikla('/adaylar/ADY-1')).toBe(
      'https://panel.ornek.test/panel/crm/adaylar/ADY-1',
    );
    expect(await servis('/crm').tikla('/bildirimler')).toBe(
      'https://panel.ornek.test/crm/bildirimler',
    );
  });

  it('başka siteye ve CRM dışına gitmez', async () => {
    for (const yol of ['/../../odeme', '.kotu.test/a', '@kotu.test', undefined, 5])
      expect(await servis('/panel/crm').tikla(yol)).toBe('https://panel.ornek.test/panel/crm');
    for (const kok of ['//kotu.test', 'https://kotu.test', '/\\kotu.test'])
      expect(await servis(kok).tikla('/adaylar')).toBe('https://panel.ornek.test/crm/adaylar');
  });

  it('kayıt zaten açıksa yeni pencere açmaz', async () => {
    const focus = vi.fn();
    const s = servis('/crm', [{ url: 'https://panel.ornek.test/crm/adaylar/A', focus }]);
    expect(await s.tikla('/adaylar/A')).toBeUndefined();
    expect(focus).toHaveBeenCalledOnce();
  });
});
