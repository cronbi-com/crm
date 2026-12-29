/**
 * Kabul cümlesi: İşletme sahibi aday formunun özel alanlarını görür, alan ekler, alanı düzenler
 * ve kapatır. Başka rol bu ekranı göremez.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useOzelAlanlar } from './useOzelAlanlar';

const YOL = '/crm/ayarlar/ozel-alanlar';
const ciz = (rol: Parameters<typeof hookCiz>[1] = 'sahip') =>
  hookCiz(useOzelAlanlar, rol, YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useOzelAlanlar', () => {
  it('alanları türü, seçenekleri ve durumuyla verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe('Bütün formlarda 2 özel alan açık.');
    expect(m.gruplar.map((g) => [g.baslik, g.listeAdi, g.cumle, g.alanlar.length])).toEqual([
      [
        'Aday formunun ek alanları',
        'Aday formunun özel alanları',
        'Aday formunda 2 özel alan açık.',
        2,
      ],
      [
        'Fırsat formunun ek alanları',
        'Fırsat formunun özel alanları',
        'Fırsat formunda açık özel alan yok.',
        0,
      ],
      [
        'Kurum formunun ek alanları',
        'Kurum formunun özel alanları',
        'Kurum formunda açık özel alan yok.',
        0,
      ],
      [
        'Kişi formunun ek alanları',
        'Kişi formunun özel alanları',
        'Kişi formunda açık özel alan yok.',
        0,
      ],
    ]);
    expect(m.alanlar.map((a) => [a.etiket, a.durumAdi, a.cumle])).toEqual([
      ['Çalışan sayısı', 'Açık', 'Sayı alanı. Doldurmak zorunlu değil.'],
      ['İlgilendiği paket', 'Açık', 'Seçim alanı. Doldurmak zorunlu değil.'],
    ]);
    expect(m.alanlar[0]?.seceneklerCumlesi).toBeNull();
    expect(m.alanlar[1]?.seceneklerCumlesi).toBe(
      'Seçenekleri şunlardır: Başlangıç, Mağaza, Kurumsal.',
    );
    expect(m.alanlar[1]?.baslangic).toEqual({
      etiket: 'İlgilendiği paket',
      secenekler: 'Başlangıç\nMağaza\nKurumsal',
      zorunlu: false,
    });
  });

  it('alan ekler ve sonucu söyler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.ekle({ etiket: 'Bölge', tur: 'metin' }));
    const sonra = await bekle(kayit, (x) => x.alanlar.length === 3);
    expect(sonra.sonuc).toBe('Alanı eklediniz. Alan artık aday formunda görünür.');
    expect(sonra.alanlar[2]?.etiket).toBe('Bölge');
  });

  it('alanı kurum formuna ekler, alan kendi grubunda görünür', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.ekle({ etiket: 'Vergi dairesi', tur: 'metin', hedef: 'kurum' }));
    const sonra = await bekle(kayit, (x) => x.gruplar[2]?.alanlar.length === 1);
    expect(sonra.sonuc).toBe('Alanı eklediniz. Alan artık kurum formunda görünür.');
    expect(sonra.gruplar[2]?.cumle).toBe('Kurum formunda 1 özel alan açık.');
    expect(sonra.gruplar[0]?.alanlar).toHaveLength(2);
    act(() => sonra.durumDegistir('vergi_dairesi'));
    const kapandi = await bekle(kayit, (x) => x.gruplar[2]?.alanlar[0]?.etkin === false);
    expect(kapandi.sonuc).toBe('Alanı kapattınız. Alan artık kurum formunda görünmez.');
  });

  it('alanı düzenler, kapatır ve açar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() =>
      ilk.duzenle(
        'calisan_sayisi',
        { etiket: 'Personel sayısı', zorunlu: true },
        ilk.alanlar[0]?.surum ?? '',
      ),
    );
    const duzenlendi = await bekle(kayit, (x) => x.alanlar[0]?.etiket === 'Personel sayısı');
    expect(duzenlendi.sonuc).toBe('Alanı kaydettiniz.');
    expect(duzenlendi.alanlar[0]?.cumle).toBe('Sayı alanı. Doldurmak zorunlu.');
    act(() => duzenlendi.durumDegistir('calisan_sayisi'));
    const kapandi = await bekle(kayit, (x) => x.alanlar[0]?.etkin === false);
    expect(kapandi.sonuc).toBe('Alanı kapattınız. Alan artık aday formunda görünmez.');
    expect(kapandi.alanlar[0]?.durumAdi).toBe('Kapalı');
    expect(kapandi.gruplar[0]?.cumle).toBe('Aday formunda 1 özel alan açık.');
    act(() => kapandi.durumDegistir('calisan_sayisi'));
    const acildi = await bekle(kayit, (x) => x.alanlar[0]?.etkin === true);
    expect(acildi.sonuc).toBe('Alanı açtınız. Alan yeniden aday formunda görünür.');
  });

  it('sunucunun ret cümlesini fırlatır, çekmece açık kalsın diye', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    let mesaj = '';
    await act(async () => {
      try {
        await ilk.ekle({ etiket: 'Çalışan sayısı', tur: 'sayi' });
      } catch (h) {
        mesaj = h instanceof Error ? h.message : '';
      }
    });
    expect(mesaj).toBe('Bu formda bu adla bir alan zaten var.');
  });

  it('ortak bu ekranı göremez', async () => {
    const m = await bekle(ciz('ortak'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });
});
