import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useAyarBolumu } from './useAyarBolumu';

/**
 * Kabul cümlesi: Teklif koşulları ve yardım kişileri kendi ekranlarında durur.
 * Bir bölümü kaydetmek öteki bölümün alanlarını silmez.
 */
const YOL = '/crm/ayarlar/teklif-kosullari';
const kosullar = (rol: Parameters<typeof hookCiz>[1] = 'sahip') =>
  hookCiz(() => useAyarBolumu('teklif-kosullari'), rol, YOL, YOL);
const kisiler = () => hookCiz(() => useAyarBolumu('yardim-kisileri'), 'sahip', YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAyarBolumu', () => {
  it('yalnız kendi alanlarını gösterir ve öteki alanlara dokunmadan kaydeder', async () => {
    const once = { ...crmDeposu().eposta.alanlar };
    const kayit = kosullar();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(Object.keys(m.sema?.properties ?? {})).toEqual(['teklif_kosullari']);
    await act(() => m.kaydet({ teklif_kosullari: 'Yeni koşul.' }));
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(sonra.sonuc).toBe('Değişiklikleri kaydettiniz.');
    expect(sonra.formSurumu).toBe(m.formSurumu + 1);
    expect(crmDeposu().eposta.alanlar).toEqual({ ...once, teklif_kosullari: 'Yeni koşul.' });
    expect(crmDeposu().denetim.at(-1)?.cumle).toBe('Murat Bey teklif koşullarını değiştirdi.');
  });

  it('kayıt reddedilirse nedenini söyler ve formu yeniden kurmaz', async () => {
    const kayit = kisiler();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(Object.keys(m.sema?.properties ?? {})).toHaveLength(6);
    await act(() => m.kaydet({ yardim_sahip_eposta: 'adres-degil' }));
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBe('Yardım ekranında işletme sahibinin e-posta adresi alanını düzeltin.');
    expect([sonra.sonuc, sonra.formSurumu]).toEqual([null, m.formSurumu]);
  });

  it('işletme sahibi olmayan kullanıcı ayarı göremez', async () => {
    const m = await bekle(kosullar('ortak'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });
});
