/**
 * Kabul cümlesi:
 * Ortak hangi ödemenin yapıldığını, hangisinin beklediğini bir bakışta görür.
 * Bekleyen ve yapılan ödemeler ayrı listelerdir. Her liste ödeme gününe göre gruplanır.
 * Özet sayıları, gün başlıklarını ve sayaç cümlesini sunucu verir. Ekran hesap yapmaz.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { rolOturumu, sarmalayiciKur } from './test/cizim';
import { listeOku, useOdemeler, type OdemeListesi } from './useOdemeler';

type Talep = Sema<'OdemeTalebi'>;
type Cevap = Sema<'OdemeTalebiListesi'>;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function modeliKur(rol: Rol, liste: OdemeListesi = 'bekleyen') {
  ornekRolSec(rol);
  const sonuc = renderHook(({ secili }) => useOdemeler(secili), {
    wrapper: sarmalayiciKur(rolOturumu(rol)),
    initialProps: { secili: liste },
  });
  await waitFor(() => expect(sonuc.result.current.yukleniyor).toBe(false));
  return sonuc;
}

/** Sunucunun cevabını olduğu gibi verir. İstenen liste ve sayfa kaydedilir. */
function cevabiVer(cevap: Cevap | ((liste: string | null, sayfa: string | null) => Cevap)) {
  const istekler: { liste: string | null; sayfa: string | null }[] = [];
  sunucu.use(
    http.get('*/api/v1/odemeler', ({ request }) => {
      const sorgu = new URL(request.url).searchParams;
      const istek = { liste: sorgu.get('durum'), sayfa: sorgu.get('sayfa') };
      istekler.push(istek);
      return HttpResponse.json(
        typeof cevap === 'function' ? cevap(istek.liste, istek.sayfa) : cevap,
      );
    }),
  );
  return istekler;
}

function satirNolari(m: { gunler: { odemeler: { no: string }[] }[] }): string[] {
  return m.gunler.flatMap((g) => g.odemeler.map((o) => o.no));
}

const KADROLU_BEKLEYEN: Talep = {
  no: 'OT-2026-10-0090',
  ortak_kodu: 'istoc-kadrolu-01',
  ortak_adi: 'Selin Çetin',
  ay: '2026-10',
  tutar: 11127,
  odeme_bicimi: 'bordro',
  durum: 'bekliyor',
  odeme_tarihi: '2026-11-30',
  belge_durumu: 'gerekmiyor',
  dokum: null,
  plan_turu: 'ay_toplami',
  taksitler: [],
  dusulen: 0,
};

const KADROLU_ODENEN: Talep = {
  ...KADROLU_BEKLEYEN,
  no: 'OT-2026-09-0090',
  ay: '2026-09',
  durum: 'odendi',
  odeme_tarihi: '2026-10-31',
};

function ozetKur(siradaki: Talep | null, parca: Partial<Sema<'OdemeDurumOzeti'>> = {}) {
  return {
    bekleyen_sayisi: siradaki ? 1 : 0,
    bekleyen_toplam: siradaki?.tutar ?? 0,
    siradaki_odeme_tarihi: siradaki?.odeme_tarihi ?? null,
    siradaki,
    belge_bekleyen_ay: null,
    yapilan_sayisi: 0,
    cok_ortakli: false,
    ...parca,
  } satisfies Sema<'OdemeDurumOzeti'>;
}

describe('listeOku', () => {
  it('adreste liste yoksa bekleyen listeyi seçer', () => {
    expect(listeOku({})).toBe('bekleyen');
    expect(listeOku({ liste: 'baska' })).toBe('bekleyen');
    expect(listeOku({ durum: 'yapilan' })).toBe('bekleyen');
    expect(listeOku({ liste: 'yapilan' })).toBe('yapilan');
  });
});

describe('useOdemeler', () => {
  it('ortağa sıradaki ödemeyi vergi dökümüyle verir', async () => {
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.hata).toBeNull();
    expect(m.cokOrtakli).toBe(false);
    expect(m.sayilar).toEqual({ bekleyen: 1, yapilan: 19 });
    expect(m.siradaki).toMatchObject({ ay: '2026-10', odemeTarihi: '2026-11-30' });
    expect(m.cevap).toEqual({
      tur: 'siradaki',
      tarih: '2026-11-30',
      satir: { tur: 'odenecek', tutar: 87392.04 },
    });
    expect(m.siradaki?.satirlar).toEqual([
      { tur: 'kdvHaric', tutar: 72826.7 },
      { tur: 'kdv', tutar: 14565.34, oran: 0.2 },
      { tur: 'stopajYok' },
      { tur: 'odenecek', tutar: 87392.04 },
    ]);
    expect(m.siradaki?.etiket).toBe('bekliyor');
    expect(m.siradaki?.yapildi).toBe(false);
    expect(m.belgeBekleyenAy).toBe('2026-10');
  });

  it('bekleyen listeyi sunucunun gün başlığıyla verir', async () => {
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.liste).toBe('bekleyen');
    expect(m.gunler).toHaveLength(1);
    expect(m.gunler[0]).toMatchObject({ tarih: '2026-11-30', sayi: 1, toplam: 72826.7 });
    expect(m.gunler[0]?.odemeler).toHaveLength(1);
    expect(m.sayacCumlesi).toBe('1 ödeme görünüyor.');
    expect(m.dahaFazlaVar).toBe(false);
  });

  it('yapılan listenin ilk sayfasını gösterir, sonra sunucudan sonraki sayfayı ister', async () => {
    const { result } = await modeliKur('ortak', 'yapilan');
    expect(satirNolari(result.current)).toHaveLength(12);
    expect(result.current.sayacCumlesi).toBe('19 ödemenin 12 tanesi görünüyor.');
    expect(result.current.dahaFazlaVar).toBe(true);
    const tarihler = result.current.gunler.map((g) => g.tarih);
    expect([...tarihler].sort().reverse()).toEqual(tarihler);

    act(() => result.current.dahaFazlaGoster());
    await waitFor(() => expect(satirNolari(result.current)).toHaveLength(19));
    expect(result.current.sayacCumlesi).toBe('19 ödemenin hepsi görünüyor.');
    expect(result.current.dahaFazlaVar).toBe(false);
    const gunler = result.current.gunler.map((g) => g.tarih);
    expect(new Set(gunler).size).toBe(gunler.length);
    expect(new Set(satirNolari(result.current)).size).toBe(19);
  });

  it('yönetim ekibine sunucunun bekleyen sayısını, toplamını ve günün sayısını verir', async () => {
    const { result } = await modeliKur('sahip');
    const m = result.current;
    expect(m.cokOrtakli).toBe(true);
    expect(m.cevap).toMatchObject({ tur: 'personel', sayi: 28 });
    expect(m.sayilar).toEqual({ bekleyen: 28, yapilan: 305 });
    expect(m.bekleyenOzeti?.toplam).toEqual(expect.any(Number));
    expect(m.bekleyenOzeti?.siradakiGun).toBe(m.gunler[0]?.tarih);
    expect(m.belgeBekleyenAy).toBeNull();
    expect(satirNolari(m)).toHaveLength(12);
    expect(m.gunler[0]?.sayi).toBeGreaterThanOrEqual(m.gunler[0]?.odemeler.length ?? 0);
    expect(m.sayacCumlesi).toBe('28 ödemenin 12 tanesi görünüyor.');
  });

  it('bir gün iki sayfaya bölünürse satırları tek gün başlığı altında toplar', async () => {
    const { result } = await modeliKur('sahip');
    act(() => result.current.dahaFazlaGoster());
    await waitFor(() => expect(satirNolari(result.current)).toHaveLength(24));
    const gunler = result.current.gunler.map((g) => g.tarih);
    expect(new Set(gunler).size).toBe(gunler.length);
  });

  it('sunucunun satır sırasını ve sayılarını değiştirmez', async () => {
    const satirlar: Talep[] = [
      { ...KADROLU_ODENEN, no: 'B', ortak_adi: 'Zeynep', odeme_tarihi: '2026-10-31' },
      { ...KADROLU_ODENEN, no: 'A', ortak_adi: 'Ali', odeme_tarihi: '2026-10-31' },
      { ...KADROLU_ODENEN, no: 'C', ortak_adi: 'Can', odeme_tarihi: '2026-09-30' },
    ];
    cevabiVer({
      durum_ozeti: ozetKur(null, { yapilan_sayisi: 40, cok_ortakli: true }),
      odeme_talepleri: satirlar,
      gunler: [
        { odeme_tarihi: '2026-10-31', sayi: 7, toplam: 999 },
        { odeme_tarihi: '2026-09-30', sayi: 33, toplam: 5 },
      ],
      toplam: 40,
      gorunen: 3,
      sayfa: 1,
      sayfa_sayisi: 1,
      cumle: 'Sunucunun cümlesi.',
    });
    const { result } = await modeliKur('ortak', 'yapilan');
    const m = result.current;
    expect(satirNolari(m)).toEqual(['B', 'A', 'C']);
    expect(m.gunler.map((g) => [g.tarih, g.sayi, g.toplam])).toEqual([
      ['2026-10-31', 7, 999],
      ['2026-09-30', 33, 5],
    ]);
    expect(m.sayacCumlesi).toBe('Sunucunun cümlesi.');
    expect(m.sayilar).toEqual({ bekleyen: 0, yapilan: 40 });
    expect(m.cokOrtakli).toBe(true);
    expect(m.cevap).toEqual({ tur: 'personel', sayi: 0 });
  });

  it('seçilen listeyi ve sayfayı sunucudan ister', async () => {
    const istekler = cevabiVer({ durum_ozeti: ozetKur(null), odeme_talepleri: [] });
    await modeliKur('ortak', 'yapilan');
    expect(istekler[0]).toEqual({ liste: 'yapilan', sayfa: '1' });
  });

  it('bordroyla prim alan kadrolu uzmana bordro cümlesini verir', async () => {
    cevabiVer({
      durum_ozeti: ozetKur(KADROLU_BEKLEYEN, { yapilan_sayisi: 1 }),
      odeme_talepleri: [KADROLU_BEKLEYEN],
    });
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.cevap).toEqual({
      tur: 'siradaki',
      tarih: '2026-11-30',
      satir: { tur: 'bordro', tutar: 11127 },
    });
    expect(m.belgeBekleyenAy).toBeNull();
    expect(m.siradaki?.satirlar).toEqual([
      { tur: 'tutar', tutar: 11127 },
      { tur: 'bordro', tutar: 11127 },
    ]);
  });

  it('stopaj belli değilse yatacak tutarı boş bırakır', async () => {
    const talep: Talep = {
      ...KADROLU_BEKLEYEN,
      ortak_kodu: 'istoc-bireysel-07',
      ortak_adi: 'Ali Kaya',
      odeme_bicimi: 'nakit',
      belge_durumu: 'bekleniyor',
      dokum: {
        kdv_haric: 5000,
        kdv_orani: null,
        kdv: null,
        stopaj_orani: null,
        stopaj: null,
        odenecek: null,
      },
    };
    cevabiVer({
      durum_ozeti: ozetKur(talep, { belge_bekleyen_ay: '2026-10' }),
      odeme_talepleri: [talep],
    });
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.cevap).toEqual({
      tur: 'siradaki',
      tarih: '2026-11-30',
      satir: { tur: 'odenecekBelirsiz' },
    });
    expect(m.siradaki?.satirlar).toEqual([
      { tur: 'kdvHaric', tutar: 5000 },
      { tur: 'kdvYok' },
      { tur: 'stopajBelirsiz' },
      { tur: 'odenecekBelirsiz' },
    ]);
    expect(m.belgeBekleyenAy).toBe('2026-10');
  });

  it('hiç ödeme yoksa bekleyen ödeme olmadığını söyler', async () => {
    cevabiVer({ durum_ozeti: ozetKur(null), odeme_talepleri: [] });
    const { result } = await modeliKur('ortak');
    expect(result.current.bos).toBe(true);
    expect(result.current.cevap).toEqual({ tur: 'bekleyenYok' });
    expect(result.current.siradaki).toBeNull();
    expect(result.current.gunler).toEqual([]);
  });

  it('yalnız seçilen liste boşsa sayfayı boş saymaz', async () => {
    cevabiVer({
      durum_ozeti: ozetKur(null, { yapilan_sayisi: 3 }),
      odeme_talepleri: [],
      gunler: [],
      toplam: 0,
      gorunen: 0,
      sayfa: 1,
      sayfa_sayisi: 1,
      cumle: 'Gösterilecek ödeme yok.',
    });
    const { result } = await modeliKur('ortak');
    expect(result.current.bos).toBe(false);
    expect(result.current.gunler).toEqual([]);
    expect(result.current.sayacCumlesi).toBeNull();
  });

  it('sunucu yeni alanları vermezse eski cevabı seçilen listeye göre gösterir', async () => {
    cevabiVer({ odeme_talepleri: [KADROLU_ODENEN, KADROLU_BEKLEYEN] });
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(satirNolari(m)).toEqual([KADROLU_BEKLEYEN.no]);
    expect(m.gunler[0]).toMatchObject({ tarih: '2026-11-30', sayi: null, toplam: null });
    expect(m.sayilar).toEqual({ bekleyen: null, yapilan: null });
    expect(m.bekleyenOzeti).toBeNull();
    expect(m.sayacCumlesi).toBeNull();
    expect(m.dahaFazlaVar).toBe(false);
    expect(m.bos).toBe(false);
    expect(m.cevap).toEqual({
      tur: 'siradaki',
      tarih: '2026-11-30',
      satir: { tur: 'bordro', tutar: 11127 },
    });
  });

  it('sunucu hatasında Türkçe mesaj verir ve yeniden dener', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu.' },
          { status: 500 },
        ),
      ),
    );
    const { result } = await modeliKur('ortak');
    expect(result.current.hata).toBe('Sunucuda bir sorun oldu.');

    sunucu.resetHandlers();
    act(() => result.current.yenidenDene());
    await waitFor(() => expect(result.current.hata).toBeNull());
    expect(satirNolari(result.current)).toHaveLength(1);
  });

  it('liste değişince özeti ekranda tutar ve yeni listeyi yükler', async () => {
    const { result, rerender } = await modeliKur('sahip');
    rerender({ secili: 'yapilan' });
    expect(result.current.yukleniyor).toBe(false);
    expect(result.current.listeYukleniyor).toBe(true);
    expect(result.current.gunler).toEqual([]);
    expect(result.current.sayilar).toEqual({ bekleyen: 28, yapilan: 305 });
    await waitFor(() => expect(result.current.listeYukleniyor).toBe(false));
    expect(result.current.liste).toBe('yapilan');
    expect(satirNolari(result.current)).toHaveLength(12);
  });
});
