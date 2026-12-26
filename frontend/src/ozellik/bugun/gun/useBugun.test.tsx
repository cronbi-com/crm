/**
 * Kabul cümlesi: "Bugün" sayfası günün çerçevesini ve her bölümü ayrı ayrı yükler.
 * Bir bölüm hata verirse öteki bölümler çalışır. Bağlantılar adres tablosundan kurulur.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Sema } from '@/baglanti/api';
import { bekle, hookCiz } from '../test/hookCiz';
import { useBugun } from './useBugun';
import { useBugunBolumu } from './useBugunBolumu';

type Rol = Parameters<typeof hookCiz>[1];
const cerceve = (rol: Rol) => hookCiz(useBugun, rol);
const bolum = (rol: Rol, kimlik: Sema<'BugunBolumKimligi'>) =>
  hookCiz(() => useBugunBolumu(kimlik), rol);

const SATIR: Sema<'BugunSatiri'> = {
  anahtar: 'gorev-1',
  tur: 'gorev',
  tur_adi: 'Görev',
  baslik: 'Adayı arayın.',
  kayit_adi: 'Ayşe Korkmaz',
  sorumlu_cumlesi: 'Sorumlusu Seda Özdemir.',
  durum_cumlesi: '2 gün gecikti.',
  vurgu: 'gecikti',
  saat: null,
  tutar: null,
  gorev: null,
  telefon: null,
  kayit: null,
  baglanti: { metin: 'Adayı açın', adres_kimligi: 'crm-aday', parametreler: {}, arama: {} },
};

function bolumYaniti(alanlar: Partial<Sema<'BugunBolumu'>>): Sema<'BugunBolumu'> {
  return {
    kimlik: 'once',
    baslik: 'Önce bunlar',
    cumle: 'Geciken 12 iş var.',
    toplam: 12,
    satirlar: [SATIR],
    fazlasi_cumlesi: '12 işin ilk 1 tanesi görünüyor.',
    tumu: null,
    ...alanlar,
  };
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  vi.unstubAllGlobals();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useBugun', () => {
  it('günün tarihini, özet cümlesini ve tek ana eylemi verir', async () => {
    const m = await bekle(cerceve('ortak'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.tarih).toBe('18 Kasım 2026 Çarşamba');
    expect(m.ozet).toBe(
      'Bugün 2 görüşmeniz ve 5 işiniz var. Geciken 3 iş ve sizi bekleyen 2 iş var.',
    );
    expect(m.anaEylem).toEqual({
      metin: 'En çok geciken işi açın',
      yol: '/crm/adaylar/$adayKodu',
      parametreler: { adayKodu: 'ADY-0002' },
      arama: {},
    });
    expect(m.bosGun).toBeNull();
  });

  it('bölümleri iki sütuna ayırır: solda işler, sağda gelenler ve para', async () => {
    const m = await bekle(cerceve('ortak'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.anaSutun.map((b) => b.kimlik)).toEqual(['once', 'isler']);
    expect(m.yanSutun.map((b) => b.kimlik)).toEqual(['bekleyenler', 'yeniler', 'para']);
    expect(m.ikiSutun).toBe(true);
    expect(m.anaSutun[0]?.baslik).toBe('Önce bunlar');
  });

  it('muhasebeye yalnız kendi bölümlerini verir', async () => {
    const m = await bekle(cerceve('muhasebe'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.anaSutun.map((b) => b.kimlik)).toEqual(['once']);
    expect(m.yanSutun.map((b) => b.kimlik)).toEqual(['bekleyenler', 'para']);
  });

  it('boş günde bölüm vermez, sıradaki işi bağlantısıyla verir', async () => {
    sunucu.use(
      http.get('*/api/v1/bugun', () =>
        HttpResponse.json({
          tarih: '2026-11-18',
          ozet_cumlesi: 'Bugün bekleyen işiniz yok.',
          ana_eylem: null,
          bolumler: [],
          bos_gun: {
            baslik: 'Bugün bekleyen işiniz yok.',
            cumle: 'Geciken iş, bugünün işi ve yanıt bekleyen iş yok.',
            siradaki_cumle: 'Sıradaki iş 10 Aralık 2026 Perşembe günü.',
            baglanti: {
              metin: 'Fırsatı açın',
              adres_kimligi: 'crm-firsat',
              parametreler: { firsatKodu: 'FRS-5001' },
              arama: {},
            },
          },
        } satisfies Sema<'Bugun'>),
      ),
    );
    const m = await bekle(cerceve('operasyon'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.ikiSutun).toBe(false);
    expect([...m.anaSutun, ...m.yanSutun]).toEqual([]);
    expect(m.anaEylem).toBeNull();
    expect(m.bosGun).toEqual({
      baslik: 'Bugün bekleyen işiniz yok.',
      cumle: 'Geciken iş, bugünün işi ve yanıt bekleyen iş yok.',
      siradaki: 'Sıradaki iş 10 Aralık 2026 Perşembe günü.',
      baglanti: {
        metin: 'Fırsatı açın',
        yol: '/crm/firsatlar/$firsatKodu',
        parametreler: { firsatKodu: 'FRS-5001' },
        arama: {},
      },
    });
  });

  it('çerçeve gelmezse hata verir ve yeniden dener', async () => {
    sunucu.use(http.get('*/api/v1/bugun', () => HttpResponse.json({}, { status: 500 })));
    const kayit = cerceve('ortak');
    const m = await bekle(kayit, (x) => x.durum === 'hata');
    if (m.durum !== 'hata') throw new Error('hata değil');
    sunucu.resetHandlers();
    act(() => m.tekrarDene());
    await bekle(kayit, (x) => x.durum === 'hazir');
  });
});

describe('useBugunBolumu', () => {
  it('satırları türü, kaydı, durumu ve tek bağlantısıyla verir', async () => {
    const m = await bekle(bolum('ortak', 'once'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.cumle).toBe('Geciken 3 iş var.');
    expect(m.satirlar[0]).toEqual({
      anahtar: 'gorev-GRV-0002',
      tur: 'gorev',
      turAdi: 'Görev',
      baslik: 'Fiyat listesini gönderin.',
      kayit: 'Mehmet Öztürk',
      sorumlu: null,
      durum: '2 gün gecikti.',
      vurgu: 'gecikti',
      saat: null,
      baglanti: {
        metin: 'Adayı açın',
        yol: '/crm/adaylar/$adayKodu',
        parametreler: { adayKodu: 'ADY-0002' },
        arama: {},
      },
      gorev: {
        kod: 'GRV-0002',
        surum: '1',
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0002',
        ertelenebilir: true,
      },
      ara: 'tel:+905550000102',
      // Görevin açıklama ucu yoktur. Bu yüzden yapay zekâ düğmesi çizilmez.
      ai: undefined,
    });
    expect(m.fazlasi).toBeNull();
    expect(m.tumu).toMatchObject({ metin: 'Bütün görevleri açın', yol: '/crm/gorevler' });
  });

  it('saatli bölümde saatsiz işe "Gün içinde" yazar', async () => {
    const m = await bekle(bolum('ortak', 'isler'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.saatli).toBe(true);
    expect(m.satirlar.map((s) => s.saat)).toEqual([
      '10:30',
      '11:30',
      '14:00',
      '16:30',
      'Gün içinde',
      'Gün içinde',
      'Gün içinde',
    ]);
  });

  it('yönetim ekibine işin sorumlusunu cümleyle söyler', async () => {
    const m = await bekle(bolum('sahip', 'once'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    const gorev = m.satirlar.find((s) => s.tur === 'gorev');
    expect(gorev?.sorumlu).toBe('Sorumlusu Seda Özdemir.');
    // Ay kapanışı açıklanabilir. Satır kaydını ve dürüst kaynak etiketini taşır.
    expect(m.satirlar[0]?.ai).toEqual({
      nesne: { tur: 'ay-kapanisi', kimlik: '2026-10' },
      konu: 'Ekim 2026 ayını kapatın.',
      uretim: 'ornek',
      eylemler: ['acikla', 'sor', 'rapor'],
    });
  });

  it('boş bölümde yalnız cümleyi verir', async () => {
    const m = await bekle(bolum('ag-lideri', 'once'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect([m.cumle, m.satirlar]).toEqual(['Geciken iş yok.', []]);
  });

  it('bölüm fazla işi cümleyle söyler ve eksik bağlantıyı kurmaz', async () => {
    sunucu.use(http.get('*/api/v1/bugun/bolumler/once', () => HttpResponse.json(bolumYaniti({}))));
    const m = await bekle(bolum('sahip', 'once'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.fazlasi).toBe('12 işin ilk 1 tanesi görünüyor.');
    // `crm-aday` adresi `adayKodu` ister. Parametre gelmedi. Bu yüzden bağlantı kurulmaz.
    expect(m.satirlar[0]?.baglanti).toBeNull();
    expect(m.tumu).toBeNull();
  });

  it('bilinmeyen adres kimliğinde bağlantı kurmaz', async () => {
    const satir = {
      ...SATIR,
      baglanti: { ...SATIR.baglanti, adres_kimligi: 'boyle-bir-adres-yok' },
    };
    sunucu.use(
      http.get('*/api/v1/bugun/bolumler/once', () =>
        HttpResponse.json(bolumYaniti({ satirlar: [satir], toplam: 1 })),
      ),
    );
    const m = await bekle(bolum('sahip', 'once'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.satirlar[0]?.baglanti).toBeNull();
  });

  it('bir bölüm hata verirse öteki bölüm çalışır, hata veren bölüm yeniden denenir', async () => {
    sunucu.use(
      http.get('*/api/v1/bugun/bolumler/once', () => HttpResponse.json({}, { status: 500 })),
    );
    const bozuk = bolum('ortak', 'once');
    const saglam = bolum('ortak', 'isler');
    const hata = await bekle(bozuk, (x) => x.durum === 'hata');
    expect((await bekle(saglam, (x) => x.durum === 'hazir')).durum).toBe('hazir');
    if (hata.durum !== 'hata') throw new Error('hata değil');
    sunucu.resetHandlers();
    act(() => hata.tekrarDene());
    await bekle(bozuk, (x) => x.durum === 'hazir');
  });
});
