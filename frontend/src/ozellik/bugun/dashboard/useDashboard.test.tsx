/**
 * Kabul cümlesi: Dashboard sayfası dönemi adresten okur. Rakamlar, her grafik ve hakediş bölümü
 * ayrı ayrı yüklenir. Bir parça hata verirse öteki parçalar çalışır. Her rakam bir sayfaya bağlanır.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Sema } from '@/baglanti/api';
import { bekle, hookCiz } from '../test/hookCiz';
import { grafikSecenegi } from './grafikSecenegi';
import { useDashboard } from './useDashboard';
import { useGostergeler } from './useGostergeler';
import { useGrafik } from './useGrafik';
import { useHakedis } from './useHakedis';

type Rol = Parameters<typeof hookCiz>[1];
const YOL = '/dashboard';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useDashboard', () => {
  it('dönem adreste yoksa bu ayı seçer ve dönemi cümleyle söyler', async () => {
    const m = await bekle(hookCiz(useDashboard, 'sahip', YOL), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.donem).toBe('bu-ay');
    expect(m.donemler).toEqual([
      { kod: 'bu-hafta', ad: 'Bu hafta' },
      { kod: 'bu-ay', ad: 'Bu ay' },
      { kod: 'bu-ceyrek', ad: 'Bu çeyrek' },
    ]);
    expect(m.ozet).toBe('Bu ay 9 yeni aday geldi ve 2 fırsat kazanıldı.');
    expect(m.aralik).toBe('1 Kasım 2026 Pazar ile 18 Kasım 2026 Çarşamba arası.');
    expect(m.karsilastirma).toBe('Rakamlar şu dönemle karşılaştırılır: Geçen ayın ilk 18 günü.');
    expect(m.grafikler.map((g) => g.kimlik)).toEqual([
      'huni',
      'zaman',
      'temsilciler',
      'talepler',
      'kayip-nedenleri',
    ]);
    expect(m.hakedisVar).toBe(true);
    expect(m.guncelleniyor).toBe(false);
  });

  it('dönemi adresten okur ve seçimi adrese yazar', async () => {
    const kayit = hookCiz(useDashboard, 'sahip', `${YOL}?donem=bu-hafta`);
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.donem).toBe('bu-hafta');
    expect(m.aralik).toBe('16 Kasım 2026 Pazartesi ile 18 Kasım 2026 Çarşamba arası.');
    act(() => m.donemSec('bu-ceyrek'));
    const sonra = await bekle(kayit, (x) => x.durum === 'hazir' && x.donem === 'bu-ceyrek');
    expect(sonra.durum).toBe('hazir');
    expect(kayit.yol()).toBe('/dashboard?donem=bu-ceyrek');
  });

  it('adresteki tanınmayan dönemi sunucuya göndermez', async () => {
    const m = await bekle(
      hookCiz(useDashboard, 'sahip', `${YOL}?donem=bu-yil`),
      (x) => x.durum === 'hazir',
    );
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.donem).toBe('bu-ay');
  });

  it('muhasebeye grafik vermez', async () => {
    const m = await bekle(hookCiz(useDashboard, 'muhasebe', YOL), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect([m.grafikler, m.hakedisVar]).toEqual([[], true]);
  });
});

describe('useGostergeler', () => {
  it('her rakamı değeri, cümlesi, değişimi ve bağlantısıyla verir', async () => {
    const m = await bekle(
      hookCiz(() => useGostergeler('bu-ay'), 'ortak', YOL),
      (x) => x.durum === 'hazir',
    );
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.gostergeler[0]).toEqual({
      anahtar: 'yeni-aday',
      baslik: 'Yeni aday',
      deger: '5',
      cumle: 'Bu ay 5 yeni aday geldi.',
      degisim: {
        yon: 'artti',
        ton: 'iyi',
        metin: '4 fazla',
        cumle: 'Geçen ayın ilk 18 gününde 1 aday gelmişti.',
      },
      baglanti: { metin: 'Adayları açın', yol: '/crm/adaylar', parametreler: {}, arama: {} },
    });
    // Anlık rakamın karşılaştırması yoktur.
    expect(m.gostergeler.find((g) => g.anahtar === 'acik-hat')?.degisim).toBeNull();
    expect(m.gostergeler.at(-1)).toMatchObject({
      anahtar: 'kazanc',
      baglanti: { yol: '/hakedis/$ay', parametreler: { ay: '2026-11' } },
    });
  });

  it('rakamlar hata verirse yeniden dener', async () => {
    sunucu.use(
      http.get('*/api/v1/dashboard/gostergeler', () => HttpResponse.json({}, { status: 500 })),
    );
    const kayit = hookCiz(() => useGostergeler('bu-ay'), 'sahip', YOL);
    const m = await bekle(kayit, (x) => x.durum === 'hata');
    if (m.durum !== 'hata') throw new Error('hata değil');
    sunucu.resetHandlers();
    act(() => m.tekrarDene());
    await bekle(kayit, (x) => x.durum === 'hazir');
  });
});

describe('useGrafik', () => {
  it('grafiği özeti, çizim seçeneği ve tablosuyla verir', async () => {
    const m = await bekle(
      hookCiz(() => useGrafik('huni', 'bu-ay'), 'sahip', YOL),
      (x) => x.durum === 'hazir',
    );
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.ozet).toBe(
      '7 açık fırsatın toplam değeri 624.500,00 ₺. En çok fırsat Görüşme aşamasında.',
    );
    expect(m.secenek).not.toBeNull();
    expect(m.bosCumle).toBeNull();
    expect(m.tablo.sutunlar).toEqual(['Aşama', 'Fırsat sayısı', 'Toplam tutar']);
    expect(m.tablo.satirlar[0]).toEqual({
      anahtar: 'gorusme',
      hucreler: ['Görüşme', '3', '162.000,00 ₺'],
    });
    expect(m.baglanti?.yol).toBe('/crm/firsatlar');
  });

  it('veri yoksa grafiği çizmez, boş cümleyi verir', async () => {
    const m = await bekle(
      hookCiz(() => useGrafik('kayip-nedenleri', 'bu-hafta'), 'sahip', YOL),
      (x) => x.durum === 'hazir',
    );
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect([m.secenek, m.bosCumle]).toEqual([null, 'Bu dönemde kaybedilen fırsat yok.']);
    expect(m.tablo.satirlar).toEqual([]);
  });

  it('bir grafik hata verirse öteki grafik çalışır', async () => {
    sunucu.use(
      http.get('*/api/v1/dashboard/grafikler/huni', () => HttpResponse.json({}, { status: 500 })),
    );
    const bozuk = hookCiz(() => useGrafik('huni', 'bu-ay'), 'sahip', YOL);
    const saglam = hookCiz(() => useGrafik('zaman', 'bu-ay'), 'sahip', YOL);
    await bekle(bozuk, (x) => x.durum === 'hata');
    expect((await bekle(saglam, (x) => x.durum === 'hazir')).durum).toBe('hazir');
  });
});

describe('grafikSecenegi', () => {
  const temel: Sema<'DashboardGrafigi'> = {
    kimlik: 'ornek',
    baslik: 'Örnek',
    ozet: 'Örnek grafik.',
    tur: 'cizgi',
    kategoriler: ['Ekim 2026', 'Kasım 2026'],
    seriler: [
      { ad: 'Yeni aday', degerler: [3, 9] },
      { ad: 'Kazanılan fırsat', degerler: [0, 2] },
    ],
    tablo: { sutunlar: [], satirlar: [] },
    bos_cumle: null,
    baglanti: null,
  };
  const seri = (secenek: ReturnType<typeof grafikSecenegi>) =>
    (secenek as { series: { type: string; name?: string; data: unknown[] }[] }).series;

  it('çizgi grafikte her seriyi adıyla çizer', () => {
    const secenek = grafikSecenegi(temel);
    expect(seri(secenek).map((s) => [s.type, s.name, s.data])).toEqual([
      ['line', 'Yeni aday', [3, 9]],
      ['line', 'Kazanılan fırsat', [0, 2]],
    ]);
  });

  it('huni, halka ve çubuk grafikte kategoriyi değerle eşler', () => {
    const tekSeri = { ...temel, seriler: [{ ad: 'Sayı', degerler: [3, 9] }] };
    const dilimler = [
      { name: 'Ekim 2026', value: 3 },
      { name: 'Kasım 2026', value: 9 },
    ];
    expect(seri(grafikSecenegi({ ...tekSeri, tur: 'huni' }))[0]).toMatchObject({
      type: 'funnel',
      data: dilimler,
    });
    expect(seri(grafikSecenegi({ ...tekSeri, tur: 'halka' }))[0]).toMatchObject({
      type: 'pie',
      data: dilimler,
    });
    expect(seri(grafikSecenegi({ ...tekSeri, tur: 'cubuk' }))[0]).toMatchObject({
      type: 'bar',
      data: [3, 9],
    });
  });

  it('seri yoksa seçenek kurmaz', () => {
    expect(grafikSecenegi({ ...temel, seriler: [], bos_cumle: 'Veri yok.' })).toBeNull();
  });
});

describe('useHakedis', () => {
  const ciz = (rol: Rol) => hookCiz(() => useHakedis('bu-ay'), rol, YOL);

  it('sahibe rakamları, dağılımı, kapanışı ve bekleyen kararları verir', async () => {
    const m = await bekle(ciz('sahip'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.baslik).toBe('Hakediş');
    expect(m.ayAdi).toBe('Kasım 2026');
    expect(m.cumle).toBe('Kasım 2026 için ortaklara 529.270,90 ₺ ödenecek.');
    expect(m.rakamlar.map((r) => [r.baslik, r.deger])).toEqual([
      ['Ortaklara ödenecek', '529.270,90 ₺'],
      ['Şirkete kalan', '2.616.543,78 ₺'],
      ['Tahsilat', '3.795.814,68 ₺'],
    ]);
    expect(m.dagilim?.secenek).not.toBeNull();
    expect(m.kapanis).toMatchObject({
      etiket: 'acik',
      durumAdi: 'Açık',
      cumle: 'Kasım 2026 ayı açık. Ay bitince kapanışı başlatın.',
      baglanti: { yol: '/yonetim/ay-kapanisi/$ay', parametreler: { ay: '2026-11' } },
    });
    expect(m.kararlar?.cumle).toBe('Onayınızı bekleyen 4 karar var.');
    expect(m.kararlar?.satirlar[0]).toMatchObject({
      tur: 'ay-kapanisi',
      baslik: 'Ekim 2026 ayını kapatın.',
      vurgu: 'gecikti',
      saat: null,
    });
    expect(m.kararlar?.tumu?.yol).toBe('/yonetim/kararlar');
    expect(m.ai).toEqual({
      nesne: { tur: 'ay-kapanisi', kimlik: '2026-11' },
      konu: 'Hakediş, Kasım 2026',
      uretim: 'ornek',
      eylemler: ['acikla', 'sor', 'rapor'],
    });
    expect(m.kararlar?.satirlar[1]?.ai?.nesne).toEqual({ tur: 'karar', kimlik: 'K-0002' });
  });

  it('ortağa yalnız kendi hakedişini verir', async () => {
    const m = await bekle(ciz('ortak'), (x) => x.durum === 'hazir');
    if (m.durum !== 'hazir') throw new Error('hazır değil');
    expect(m.rakamlar.map((r) => r.anahtar)).toEqual(['kazanc', 'tahsilat']);
    expect([m.dagilim, m.kapanis, m.kararlar]).toEqual([null, null, null]);
    expect(m.ai?.nesne).toEqual({ tur: 'hakedis-ayi', kimlik: '2026-11' });
  });
});
