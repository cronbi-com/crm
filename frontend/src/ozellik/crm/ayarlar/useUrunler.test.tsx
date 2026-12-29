/**
 * Kabul cümlesi: İşletme sahibi ve operasyon ekibi ürün kataloğunu görür, ürün ekler, ürünü
 * düzenler ve kapatır. Başka rol kataloğu yalnız okur.
 *
 * Katalog projeye özeldir. Üç Segika paketi Segika projesindedir. Bu yüzden testler Segika
 * alan adıyla çalışır. Örnek sunucu projeyi alan adından seçer.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useUrunler } from './useUrunler';

const YOL = '/crm/ayarlar/urunler';
const ciz = (rol: Parameters<typeof hookCiz>[1] = 'sahip') => hookCiz(useUrunler, rol, YOL, YOL);

/** Vitest, jsdom ortamında sayfanın adresini değiştiren nesneyi `jsdom` adıyla verir. */
const sayfa = (globalThis as unknown as { jsdom: { reconfigure: (ayar: { url: string }) => void } })
  .jsdom;
const ILK_ADRES = window.location.href;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => sayfa.reconfigure({ url: 'http://segika.localhost:3000/' }));
afterEach(() => {
  sayfa.reconfigure({ url: ILK_ADRES });
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useUrunler', () => {
  it('ürünleri cümlesi, özellikleri ve durumuyla verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir' && x.yonetebilir);
    expect(m.cumle).toBe('Katalogda 3 ürün açık.');
    expect(m.urunler).toHaveLength(3);
    const tesvik = m.urunler.find((u) => u.ad === 'Teşvik');
    expect(tesvik).toMatchObject({
      cumle: 'Birim fiyatı 30.000 ₺. Fiyata yüzde 20 KDV eklenir.',
      ozellikler: ['SGK teşvik hesaplama'],
      durumAdi: 'Açık',
      baslangic: {
        ad: 'Teşvik',
        birim_fiyat: 30000,
        kdv_yuzdesi: 20,
        ozellikler: 'SGK teşvik hesaplama',
      },
    });
    expect(m.urunler.find((u) => u.ad === 'Teşvik + Otomasyon')?.ozellikler).toHaveLength(10);
    expect(m.yalnizOkur).toBe(false);
  });

  it('ürün ekler, düzenler ve sonucu söyler', async () => {
    const kayit = ciz('operasyon');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.yonetebilir);
    await act(() => ilk.ekle({ ad: 'Ek modül', birim_fiyat: 5000, kdv_yuzdesi: 20 }));
    const eklendi = await bekle(kayit, (x) => x.urunler.length === 4);
    expect(eklendi.sonuc).toBe('Ürünü eklediniz. Ürün artık teklif formunda görünür.');
    const kod = eklendi.urunler.find((u) => u.ad === 'Ek modül')?.kod ?? '';
    await act(() =>
      eklendi.duzenle(
        kod,
        { ad: 'Ek modül', birim_fiyat: 6000, kdv_yuzdesi: 20, ozellikler: 'A' },
        eklendi.urunler.find((u) => u.kod === kod)?.surum ?? '',
      ),
    );
    const sonra = await bekle(kayit, (x) => x.sonuc === 'Ürünü kaydettiniz.');
    expect(sonra.urunler.find((u) => u.kod === kod)?.ozellikler).toEqual(['A']);
  });

  it('ürünü kapatır ve yeniden açar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.yonetebilir);
    act(() => ilk.durumDegistir('URN-0006'));
    const kapali = await bekle(kayit, (x) => x.cumle === 'Katalogda 2 ürün açık.');
    expect(kapali.sonuc).toBe('Ürünü kapattınız. Ürün artık teklif formunda görünmez.');
    expect(kapali.urunler.find((u) => u.kod === 'URN-0006')?.durumAdi).toBe('Kapalı');
    await bekle(kayit, (x) => x.bekleyen === null);
    act(() => kayit.son?.durumDegistir('URN-0006'));
    const acik = await bekle(kayit, (x) => x.cumle === 'Katalogda 3 ürün açık.');
    expect(acik.sonuc).toBe('Ürünü açtınız. Ürün yeniden teklif formunda görünür.');
  });

  it('ortak ve muhasebe kataloğu yalnız okur', async () => {
    for (const rol of ['ortak', 'muhasebe'] as const) {
      const m = await bekle(ciz(rol), (x) => x.durum === 'hazir' && x.yalnizOkur);
      expect(m.yonetebilir).toBe(false);
      expect(m.urunler).toHaveLength(3);
      act(() => m.durumDegistir('URN-0006'));
      expect(m.bekleyen).toBeNull();
    }
  });
});
