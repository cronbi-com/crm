/**
 * Kabul cümlesi: Ortak, adaylarını sıradaki işiyle görür. Geciken ve bugünkü işi olan aday üstte durur.
 * Özet bugünkü ve geciken işi cümleyle söyler. Süzgeç adreste durur.
 */
import { act } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useAdayListesi } from './useAdayListesi';

const ciz = (rol: Parameters<typeof hookCiz>[1], yol = '/crm/adaylar') =>
  hookCiz(useAdayListesi, rol, '/crm/adaylar', yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAdayListesi', () => {
  it('ortağa açık aday, bugünkü iş ve geciken iş sayısını cümleyle söyler', async () => {
    const m = await bekle(ciz('ortak'), (x) => !x.yukleniyor);
    expect(m.ozetBasligi).toBe('Adaylarınızın özeti');
    expect(m.ozet).toEqual([
      '6 açık adayınız var.',
      'Bugün 2 adayla işiniz var.',
      '1 adayın işi gecikti.',
    ]);
    expect(m.kartlar).toHaveLength(7);
  });

  it('yönetim ekibine projenin sayılarını söyler', async () => {
    const m = await bekle(ciz('sahip'), (x) => !x.yukleniyor);
    expect(m.ozetBasligi).toBe('Projedeki adayların özeti');
    expect(m.ozet).toEqual([
      'Projede 11 açık aday var.',
      'Bugün 3 adayın işi var.',
      '2 adayın işi gecikti.',
    ]);
  });

  it('geciken işi olan adayı en üstte ve işiyle gösterir', async () => {
    const m = await bekle(ciz('ortak'), (x) => !x.yukleniyor);
    const ilk = m.kartlar[0];
    expect(ilk?.kod).toBe('ADY-0002');
    expect(ilk?.ad).toBe('Mehmet Öztürk');
    expect(ilk?.kurumAdi).toBe('Öztürk Hırdavat');
    expect(ilk?.durumMetni).toBe('İlgi: Anlatılmadı');
    expect(ilk?.is).toBe('Fiyat listesini gönderin.');
    expect(ilk?.isZamani).toBe('gecikti');
    expect(ilk?.adres).toBe('/crm/adaylar/ADY-0002');
  });

  it('durum süzgecini adrese yazar ve sunucudan süzülmüş listeyi alır', async () => {
    const kayit = ciz('ortak');
    const m = await bekle(kayit, (x) => !x.yukleniyor);
    act(() => m.durumSec('arama'));
    const sonra = await bekle(kayit, (x) => !x.yukleniyor && x.kartlar.length === 2);
    expect(kayit.yol()).toBe('/crm/adaylar?adim=arama');
    expect(sonra.kartlar.map((k) => k.kod).sort()).toEqual(['ADY-0001', 'ADY-0005']);
    expect(sonra.secimDegeri).toBe('arama');
    // Özet süzgeçten etkilenmez. Sayılar bütün adaylar içindir.
    expect(sonra.ozet[0]).toBe('6 açık adayınız var.');
  });

  it('adreste gelen aramayı ada ve kuruma uygular', async () => {
    const m = await bekle(ciz('ortak', '/crm/adaylar?ara=hırdavat'), (x) => !x.yukleniyor);
    expect(m.kartlar.map((k) => k.kod)).toEqual(['ADY-0002']);
    expect(m.aramaSonucu).toBe('“hırdavat” için 1 aday bulundu.');
    expect(m.aramadaYok).toBe(false);
  });

  it('aramada sonuç yoksa bunu söyler ve temizleme süzgeci siler', async () => {
    const kayit = ciz('ortak', '/crm/adaylar?ara=olmayan');
    const m = await bekle(kayit, (x) => !x.yukleniyor);
    expect(m.aramadaYok).toBe(true);
    act(() => m.temizle());
    await bekle(kayit, (x) => x.kartlar.length === 7);
    expect(kayit.yol()).toBe('/crm/adaylar');
  });

  it('tanımadığı durumu yok sayar', async () => {
    const m = await bekle(ciz('ortak', '/crm/adaylar?adim=silindi'), (x) => !x.yukleniyor);
    expect(m.secimDegeri).toBe('hepsi');
    expect(m.kartlar).toHaveLength(7);
  });

  it('sunucu 403 dönerse yetki yok der, 500 dönerse hata der', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/adaylar', () =>
        HttpResponse.json(
          { kod: 'yetki-yok', mesaj: 'Bu bilgiyi görme izniniz yok.' },
          { status: 403 },
        ),
      ),
    );
    const yasak = await bekle(ciz('ortak'), (x) => !x.yukleniyor);
    expect(yasak.yetkiYok).toBe(true);
    expect(yasak.hata).toBe(false);
    sunucu.use(
      http.get('*/api/v1/crm/adaylar', () =>
        HttpResponse.json({ kod: 'sorun', mesaj: 'Bir sorun oldu.' }, { status: 500 }),
      ),
    );
    const hatali = await bekle(ciz('ortak'), (x) => !x.yukleniyor);
    expect(hatali.hata).toBe(true);
    expect(hatali.yetkiYok).toBe(false);
  });

  describe('çok uzun listede', () => {
    /** Sunucunun parça parça verdiği liste. İstenen adresleri de tutar. */
    function uzunListe(toplam: number, bozuk: { sayfa?: number } = {}) {
      const istekler: URLSearchParams[] = [];
      sunucu.use(
        http.get('*/api/v1/crm/adaylar', async ({ request }) => {
          const sorgu = new URL(request.url).searchParams;
          istekler.push(sorgu);
          // Arama gerçek sunucudaki gibi biraz sürer.
          if (sorgu.get('ara')) await delay(300);
          const sayfa = Number(sorgu.get('sayfa'));
          if (sayfa === bozuk.sayfa) {
            return HttpResponse.json({ kod: 'sorun', mesaj: 'Bir sorun oldu.' }, { status: 500 });
          }
          const boyut = Number(sorgu.get('sayfa_boyutu'));
          const bulunan = sorgu.get('ara') ? 1 : toplam;
          const ilk = (sayfa - 1) * boyut;
          const adet = Math.max(0, Math.min(boyut, bulunan - ilk));
          return HttpResponse.json({
            adaylar: Array.from({ length: adet }, (_, sira) => ({
              kod: `ADY-${String(ilk + sira + 1).padStart(5, '0')}`,
              ad: `Aday ${ilk + sira + 1}`,
              kurum_adi: 'Deneme Kurumu',
              durum: 'yeni',
              siradaki_is: null,
              siradaki_is_zamani: null,
              siradaki_is_tarihi: null,
              surum: '1',
            })),
            ozet: { toplam, bugun_is: 0, gecikmis_is: 0 },
            sayfalama: {
              sayfa,
              sayfa_boyutu: boyut,
              sayfa_sayisi: Math.max(1, Math.ceil(bulunan / boyut)),
              toplam: bulunan,
              gorunen: ilk + adet,
              cumle: '',
            },
          });
        }),
      );
      return istekler;
    }

    it('ilk istekte yalnız bir parça okur, sonraki parça istenince gelir', async () => {
      const istekler = uzunListe(250);
      const kayit = ciz('sahip');
      const m = await bekle(kayit, (x) => !x.yukleniyor);
      expect(m.kartlar).toHaveLength(100);
      expect(m.uzak.toplam).toBe(250);
      expect(istekler.map((s) => s.get('sayfa'))).toEqual(['1']);
      act(() => m.uzak.getir());
      const iki = await bekle(kayit, (x) => x.kartlar.length === 200);
      act(() => iki.uzak.getir());
      const uc = await bekle(kayit, (x) => x.kartlar.length === 250);
      expect(uc.uzak.toplam).toBe(250);
      // Kalan yoksa yeni istek çıkmaz.
      act(() => uc.uzak.getir());
      expect(istekler.map((s) => s.get('sayfa'))).toEqual(['1', '2', '3']);
    });

    it('sonraki parça gelmezse eldeki listeyi korur ve aynı parçayı yeniden ister', async () => {
      const bozuk: { sayfa?: number } = { sayfa: 2 };
      const istekler = uzunListe(250, bozuk);
      const kayit = ciz('sahip');
      const m = await bekle(kayit, (x) => !x.yukleniyor);
      act(() => m.uzak.getir());
      const kalan = await bekle(kayit, (x) => x.uzak.hata === true);
      expect(kalan.hata).toBe(false);
      expect(kalan.kartlar).toHaveLength(100);
      expect(kalan.ozet).not.toHaveLength(0);
      bozuk.sayfa = undefined;
      act(() => kalan.uzak.getir());
      const sonra = await bekle(kayit, (x) => x.kartlar.length === 200);
      expect(sonra.uzak.hata).toBe(false);
      expect(istekler.map((s) => s.get('sayfa'))).toEqual(['1', '2', '2']);
    });

    it('liste yenilenirken istenen parça yenilemeyi yarıda kesmez', async () => {
      const istekler = uzunListe(250);
      const kayit = ciz('sahip');
      const m = await bekle(kayit, (x) => !x.yukleniyor);
      act(() => {
        m.tekrarDene();
      });
      await bekle(kayit, (x) => x !== m);
      act(() => kayit.son?.uzak.getir());
      await bekle(kayit, (x) => x.kartlar.length === 200);
      expect(istekler.map((s) => s.get('sayfa'))).toEqual(['1', '1', '2']);
    });

    it('aramayı sunucu yapar ve arama sürerken süzgeç satırını kaldırmaz', async () => {
      const istekler = uzunListe(250);
      const kayit = ciz('sahip');
      const m = await bekle(kayit, (x) => !x.yukleniyor);
      act(() => m.aramaYap('aday 240'));
      const ara = await bekle(kayit, (x) => x.yenileniyor);
      // Süzgeç satırı `yukleniyor` doğruyken gizlenir. Arama sürerken gizlenmez ve sonuç yazılmaz.
      expect(ara.yukleniyor).toBe(false);
      expect(ara.aramaSonucu).toBeNull();
      expect(ara.bos || ara.aramadaYok).toBe(false);
      const sonra = await bekle(kayit, (x) => !x.yenileniyor);
      expect(istekler.at(-1)?.get('ara')).toBe('aday 240');
      expect(sonra.aramaSonucu).toBe('“aday 240” için 1 aday bulundu.');
    });
  });
});
