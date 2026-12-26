/**
 * Kabul cümlesi: Ortak fırsatına teklif hazırlar. Sunucu toplamı hesaplar. Kalem silinince eski hesap
 * ekranda kalmaz. Ortak teklifin durumunu yalnız sunucunun izin verdiği duruma taşır.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useTeklif } from './useTeklif';
import { useYeniTeklif } from './useYeniTeklif';

const yeni = (kod: string) =>
  hookCiz(
    () => useYeniTeklif(kod),
    'ortak',
    '/crm/firsatlar/$firsatKodu/teklif',
    `/crm/firsatlar/${kod}/teklif`,
  );
const teklif = (kod: string, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useTeklif(kod), rol, '/crm/teklifler/$teklifKodu', `/crm/teklifler/${kod}`);

const KALEM = { urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 10 };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useYeniTeklif', () => {
  it('ürün seçilince sunucunun hesabını verir, kalem silinince hesabı kaldırır', async () => {
    const kayit = yeni('FRS-0001');
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir');
    expect(ilk.hesap).toBeNull();
    expect(ilk.toplamCumlesi).toBeNull();
    act(() => ilk.degis({ para_birimi: 'TRY', kalemler: [KALEM] }));
    const dolu = await bekle(kayit, (m) => m.hesap !== null);
    expect(dolu.hesap?.genel_toplam).toBe(103680);
    expect(dolu.toplamCumlesi).toBe('Teklifin genel toplamı 103.680 ₺.');
    act(() => dolu.degis({ para_birimi: 'TRY', kalemler: [] }));
    const bos = await bekle(kayit, (m) => m.hesap === null);
    expect(bos.toplamCumlesi).toBeNull();
    expect(bos.hesapHatasi).toBeNull();
  });

  it('sunucu hesabı reddederse sunucunun cümlesini verir ve eski hesabı göstermez', async () => {
    const kayit = yeni('FRS-0001');
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir');
    act(() => ilk.degis({ para_birimi: 'TRY', kalemler: [KALEM] }));
    const dolu = await bekle(kayit, (m) => m.hesap !== null);
    act(() => dolu.degis({ para_birimi: 'TRY', kalemler: [{ ...KALEM, iskonto_yuzdesi: 150 }] }));
    const hatali = await bekle(kayit, (m) => m.hesapHatasi !== null);
    expect(hatali.hesap).toBeNull();
    expect(hatali.hesapHatasi).toBe('İskonto yüzdesi 0 ile 100 arasında olmalı.');
  });

  it('başka ortağın fırsatını bulunamadı sayar, kapalı fırsatı kapalı diye bildirir', async () => {
    expect((await bekle(yeni('FRS-0007'), (m) => m.durum !== 'yukleniyor')).durum).toBe(
      'bulunamadi',
    );
    const kapali = await bekle(yeni('FRS-0004'), (m) => m.durum !== 'yukleniyor');
    expect(kapali.durum).toBe('hazir');
    expect(kapali.firsatKapali).toBe(true);
  });
});

describe('useTeklif', () => {
  it('sunucunun izin verdiği sonraki durumları verir ve durumu değiştirir', async () => {
    const kayit = teklif('TKL-0001');
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir' && m.izin.hazir);
    expect(ilk.sonrakiDurumlar).toEqual(['kabul', 'red']);
    act(() => ilk.durumDegistir('kabul'));
    // Karar önce onay bekler. Onaysız istek gitmez.
    const onay = await bekle(kayit, (m) => m.karar === 'kabul');
    expect(onay.teklif?.durum).toBe('gonderildi');
    act(() => onay.kararOnayla());
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.karar).toBeNull();
    expect(sonra.sonuc).toBe('Teklifin durumunu “Kabul edildi” yaptınız.');
    expect(sonra.teklif?.durum).toBe('kabul');
    expect(sonra.sonrakiDurumlar).toEqual([]);
  });

  it('başka ortağın teklifini bulunamadı sayar', async () => {
    expect((await bekle(teklif('TKL-0002'), (m) => m.durum !== 'yukleniyor')).durum).toBe(
      'bulunamadi',
    );
  });

  it('muhasebe teklifin durumunu değiştirir ama kayda yazamaz', async () => {
    const kayit = teklif('TKL-0001', 'muhasebe');
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir' && m.izin.hazir);
    expect(ilk.izin).toMatchObject({ yazabilir: false, teklifDurumuDegistirebilir: true });
    expect(ilk.sonrakiDurumlar).toEqual(['kabul', 'red']);
    act(() => ilk.durumDegistir('kabul'));
    const onay = await bekle(kayit, (m) => m.karar === 'kabul');
    act(() => onay.kararOnayla());
    const sonra = await bekle(kayit, (m) => m.teklif?.durum === 'kabul');
    expect(sonra.sonuc).toBe('Teklifin durumunu “Kabul edildi” yaptınız.');
  });
});
