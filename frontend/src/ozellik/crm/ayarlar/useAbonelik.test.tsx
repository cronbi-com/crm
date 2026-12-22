/**
 * Kabul cümlesi: İşletme sahibi planını ve ödeme geçmişini görür, ödemesini bildirir. Sahip ya da
 * muhasebe bildirimi onaylar. Cümleleri ve bitiş gününü sunucu verir.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useAbonelik } from './useAbonelik';

const YOL = '/crm/ayarlar/abonelik';
const ciz = (rol: Parameters<typeof hookCiz>[1] = 'sahip') => hookCiz(useAbonelik, rol, YOL, YOL);
const ODEME = { odeme_tarihi: '2026-11-17', tutar: 4500, dekont_no: '2026-11-0107' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAbonelik', () => {
  it('planı, cümleleri ve ödeme geçmişini verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.durumAdi).toBe('Etkin');
    expect(m.cumleler[2]).toBe('Aboneliğiniz etkin. Abonelik 30 Kasım 2026 Pazartesi günü biter.');
    expect(m.bilgiler).toEqual([
      { etiket: 'Plan', deger: 'Ekip' },
      { etiket: 'Kullanıcı sınırı', deger: '10 kullanıcı' },
      { etiket: 'Ödeme dönemi', deger: 'Aylık' },
      { etiket: 'Dönem tutarı', deger: '4.500 ₺' },
      { etiket: 'Bitiş günü', deger: '30 Kasım 2026 Pazartesi' },
    ]);
    expect(m.bildirebilir).toBe(true);
    expect(m.odemeler).toHaveLength(1);
    expect(m.odemeler[0]).toMatchObject({
      baslik: 'ODM-0001 numaralı ödeme',
      durumAdi: 'Onaylandı',
      kararCumlesi: 'Elif Aksoy ödemeyi 29 Ekim 2026 Perşembe günü onayladı.',
      kararVerilebilir: false,
    });
  });

  it('ödemeyi bildirir, onaylar ve bitiş günü uzar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.bildir(ODEME));
    const bildirildi = await bekle(kayit, (x) => x.odemeler.length === 2);
    expect(bildirildi.sonuc).toBe('Ödemeyi bildirdiniz. Bildirim onay bekliyor.');
    expect(bildirildi.odemeler[0]).toMatchObject({
      durumAdi: 'Onay bekliyor',
      kararVerilebilir: true,
    });
    act(() => bildirildi.kararVer('ODM-0002', 'onayla'));
    const onaylandi = await bekle(kayit, (x) => x.odemeler[0]?.durumAdi === 'Onaylandı');
    expect(onaylandi.sonuc).toBe('Ödemeyi onayladınız. Abonelik süresi uzadı.');
    expect(onaylandi.bilgiler[4]).toEqual({
      etiket: 'Bitiş günü',
      deger: '30 Aralık 2026 Çarşamba',
    });
  });

  it('muhasebe bildiremez ama reddedebilir', async () => {
    const sahip = ciz();
    await act(async () => (await bekle(sahip, (x) => x.durum === 'hazir')).bildir(ODEME));
    await bekle(sahip, (x) => x.odemeler.length === 2);
    const kayit = ciz('muhasebe');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.bildirebilir).toBe(false);
    act(() => ilk.kararVer('ODM-0002', 'reddet'));
    const sonra = await bekle(kayit, (x) => x.odemeler[0]?.durumAdi === 'Reddedildi');
    expect(sonra.sonuc).toBe('Ödemeyi reddettiniz.');
  });

  it('sunucunun ret cümlesini fırlatır, çekmece açık kalsın diye', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let mesaj = '';
    await act(async () => {
      try {
        await ilk.bildir({ ...ODEME, odeme_tarihi: '2026-11-19' });
      } catch (h) {
        mesaj = h instanceof Error ? h.message : '';
      }
    });
    expect(mesaj).toBe('Ödeme günü bugünden sonra olamaz.');
  });

  it('ortak bu ekranı göremez', async () => {
    const m = await bekle(ciz('ortak'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });
});
