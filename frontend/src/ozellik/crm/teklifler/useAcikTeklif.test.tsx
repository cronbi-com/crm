/**
 * Kabul cümlesi: Müşteri teklifin web bağlantısını oturum açmadan açar ve belgeyi görür.
 * Geçersiz bağlantı yalın bir cümleyle karşılanır.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla, oturumuKapat } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useAcikTeklif } from './useAcikTeklif';
import type { PanoyaYaz } from '../ortak/panoyaYaz';
import { useTeklif } from './useTeklif';

const acik = (belirtec: string) =>
  hookCiz(() => useAcikTeklif(belirtec), 'ortak', '/teklif/$belirtec', `/teklif/${belirtec}`);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAcikTeklif: eski sunucu', () => {
  it('paketler ve koşullar gelmezse sayfa boş listeyle çalışır', async () => {
    sunucu.use(
      http.get('*/teklif-baglantisi/:belirtec', () =>
        HttpResponse.json({
          belge_html: '<p>Belge</p>',
          cumle: 'Bağlantı çalışır.',
          onay: {
            durum: 'bekliyor',
            toplam_cumlesi: 'Teklifin toplamı.',
            cumle: 'Okuyun.',
            belge_surumu: 'a',
          },
        }),
      ),
    );
    const model = await bekle(acik('A'.repeat(32)), (m) => m.durum === 'hazir');
    expect(model.paketler).toEqual([]);
    expect(model.onay?.kosullar).toEqual([]);
    act(() => model.onayIste());
  });
});

describe('useTeklif: web bağlantısı', () => {
  const ciz = (rol: Parameters<typeof hookCiz>[1], panoyaYaz: PanoyaYaz) =>
    hookCiz(
      () => useTeklif('TKL-0001', { panoyaYaz }),
      rol,
      '/crm/teklifler/$teklifKodu',
      '/crm/teklifler/TKL-0001',
    );

  it('bağlantıyı oluşturur, panoya kopyalar ve geçerlilik cümlesini verir', async () => {
    const pano = vi.fn<PanoyaYaz>((metin) => metin.then(() => undefined));
    const kayit = ciz('ortak', pano);
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir' && m.izin.yazabilir);
    expect(ilk.baglanti).toBeNull();
    await act(() => ilk.baglantiyiKopyala());
    const sonra = await bekle(kayit, (m) => m.baglanti !== null);
    expect(sonra.baglanti?.cumle).toBe(
      'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    );
    expect(await pano.mock.calls[0]?.[0]).toBe(sonra.baglanti?.adres);
    expect(sonra.baglantiSonucu).toBe(
      'Bağlantıyı kopyaladınız. Bağlantıyı müşteriye gönderebilirsiniz.',
    );
    // İkinci kopyalama yeni bağlantı üretmez.
    await act(() => sonra.baglantiyiKopyala());
    expect(crmDeposu().teklifBaglantilari).toHaveLength(1);
  });

  it('pano kapalıysa adresi ekranda bırakır ve nedenini söyler', async () => {
    const kayit = ciz('ortak', () => Promise.reject(new Error('kapalı')));
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir' && m.izin.yazabilir);
    await act(() => ilk.baglantiyiKopyala());
    const sonra = await bekle(kayit, (m) => m.baglantiHatasi !== null);
    expect(sonra.baglantiHatasi).toBe('Bağlantı kopyalanamadı. Adresi aşağıdan elle kopyalayın.');
    expect((await bekle(kayit, (m) => m.baglanti !== null)).baglanti?.adres).toContain('/teklif/');
  });

  it('bağlantıyı iptal eder', async () => {
    const kayit = ciz('ortak', (metin) => metin.then(() => undefined));
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir' && m.izin.yazabilir);
    await act(() => ilk.baglantiyiKopyala());
    const varken = await bekle(kayit, (m) => m.baglanti !== null);
    act(() => varken.baglantiyiIptalEt());
    const sonra = await bekle(kayit, (m) => m.baglanti === null && m.baglantiSonucu !== null);
    expect(sonra.baglantiSonucu).toBe('Bağlantıyı iptal ettiniz. Eski bağlantı artık açılmaz.');
  });

  it('muhasebe bağlantı oluşturamaz', async () => {
    const pano = vi.fn<PanoyaYaz>((metin) => metin.then(() => undefined));
    const kayit = ciz('muhasebe', pano);
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    await act(() => m.baglantiyiKopyala());
    expect(pano).not.toHaveBeenCalled();
    expect(crmDeposu().teklifBaglantilari).toHaveLength(0);
  });
});

describe('useAcikTeklif', () => {
  it('oturum olmadan belgeyi ve geçerlilik cümlesini verir', async () => {
    const yazan = hookCiz(
      () => useTeklif('TKL-0001', { panoyaYaz: (metin) => metin.then(() => undefined) }),
      'ortak',
      '/crm/teklifler/$teklifKodu',
      '/crm/teklifler/TKL-0001',
    );
    const ilk = await bekle(yazan, (m) => m.durum === 'hazir' && m.izin.yazabilir);
    await act(() => ilk.baglantiyiKopyala());
    const belirtec = (await bekle(yazan, (m) => m.baglanti !== null)).baglanti?.belirtec ?? '';
    oturumuKapat();
    const m = await bekle(acik(belirtec), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe(
      'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    );
    expect(m.belge).toContain('Akın Mobilya için hazırlandı.');
  });

  it('bilinmeyen belirteç ve bozuk biçim geçersiz bağlantıdır', async () => {
    oturumuKapat();
    const bilinmeyen = await bekle(
      acik('ornek-belirtec-0123456789abcdefghijkl'),
      (x) => x.durum !== 'yukleniyor',
    );
    expect(bilinmeyen.durum).toBe('gecersiz');
    expect(bilinmeyen.belge).toBeNull();
    const bozuk = await bekle(acik('kisa'), (x) => x.durum !== 'yukleniyor');
    expect(bozuk.durum).toBe('gecersiz');
  });
});
