/**
 * Kabul cümlesi:
 * Ortak hangi ödemenin yapıldığını, hangisinin beklediğini bir bakışta görür.
 * Her ödemede tarih cümlesi, KDV hariç tutar, KDV ve stopaj ayrı ve açık adlı satırlardadır.
 * Durum etiketi vardır.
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
import { SAYFA_BOYU, useOdemeler } from './useOdemeler';

type Talep = Sema<'OdemeTalebi'>;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function modeliKur(rol: Rol) {
  ornekRolSec(rol);
  const sonuc = renderHook(() => useOdemeler(), { wrapper: sarmalayiciKur(rolOturumu(rol)) });
  await waitFor(() => expect(sonuc.result.current.yukleniyor).toBe(false));
  return sonuc;
}

function listeyiVer(talepler: Talep[]) {
  sunucu.use(
    http.get('*/api/v1/odemeler', () =>
      HttpResponse.json({ odeme_talepleri: talepler } satisfies Sema<'OdemeTalebiListesi'>),
    ),
  );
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
};

const KADROLU_TALEPLERI: Talep[] = [
  KADROLU_BEKLEYEN,
  {
    no: 'OT-2026-09-0090',
    ortak_kodu: 'istoc-kadrolu-01',
    ortak_adi: 'Selin Çetin',
    ay: '2026-09',
    tutar: 11127,
    odeme_bicimi: 'bordro',
    durum: 'odendi',
    odeme_tarihi: '2026-10-31',
    belge_durumu: 'gerekmiyor',
    dokum: null,
  },
];

describe('useOdemeler', () => {
  it('ortağa sıradaki ödemeyi vergi dökümüyle verir', async () => {
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.hata).toBeNull();
    expect(m.cokOrtakli).toBe(false);
    expect(m.bekleyenler).toHaveLength(1);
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
    expect(m.belgeEksik).toBe(true);
  });

  it('yapılan ödemeleri yeniden eskiye sıralar ve 12 satır gösterir', async () => {
    const { result } = await modeliKur('ortak');
    const { yapilanlar, gorunenYapilanlar } = result.current;
    expect(yapilanlar).toHaveLength(19);
    expect(yapilanlar.every((y) => y.etiket === 'odendi')).toBe(true);
    const tarihler = yapilanlar.map((y) => y.odemeTarihi);
    expect([...tarihler].sort().reverse()).toEqual(tarihler);
    expect(gorunenYapilanlar).toHaveLength(SAYFA_BOYU);
    expect(result.current.dahaFazlaVar).toBe(true);

    act(() => result.current.dahaFazlaGoster());
    expect(result.current.gorunenYapilanlar).toHaveLength(19);
    expect(result.current.dahaFazlaVar).toBe(false);
  });

  it('yapılan ödemenin hücreleri sunucunun tutarlarını taşır', async () => {
    const { result } = await modeliKur('ortak');
    const satir = result.current.yapilanlar[0];
    expect(satir?.hucreler.kdvHaric).toEqual(expect.any(Number));
    expect(satir?.hucreler.stopaj).toBe(0);
  });

  it('yönetim ekibine projedeki bekleyen ödeme sayısını verir', async () => {
    const { result } = await modeliKur('sahip');
    const m = result.current;
    expect(m.cokOrtakli).toBe(true);
    expect(m.cevap.tur).toBe('personel');
    expect(m.cevap).toMatchObject({ sayi: m.bekleyenler.length });
    expect(m.bekleyenler.length).toBeGreaterThan(5);
    expect(m.belgeEksik).toBe(false);
    const tarihler = m.bekleyenler.map((b) => b.odemeTarihi);
    expect([...tarihler].sort()).toEqual(tarihler);
    const bordro = [...m.bekleyenler, ...m.yapilanlar].find((s) => s.odemeBicimi === 'bordro');
    expect(bordro?.satirlar).toEqual([{ tur: 'bordro', tutar: bordro?.tutar }]);
  });

  it('bordroyla prim alan kadrolu uzmana bordro cümlesini verir', async () => {
    listeyiVer(KADROLU_TALEPLERI);
    const { result } = await modeliKur('ortak');
    const m = result.current;
    expect(m.cevap).toEqual({
      tur: 'siradaki',
      tarih: '2026-11-30',
      satir: { tur: 'bordro', tutar: 11127 },
    });
    expect(m.belgeEksik).toBe(false);
    expect(m.yapilanlar[0]?.hucreler).toMatchObject({
      kdvHaric: 11127,
      kdv: 'yok',
      stopaj: 'bordro',
      odenecek: 'bordro',
    });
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
    listeyiVer([talep]);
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
    expect(m.yapilanlar).toEqual([]);
  });

  it('liste boşsa bekleyen ödeme olmadığını söyler', async () => {
    listeyiVer([]);
    const { result } = await modeliKur('ortak');
    expect(result.current.bos).toBe(true);
    expect(result.current.cevap).toEqual({ tur: 'bekleyenYok' });
    expect(result.current.siradaki).toBeNull();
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
    expect(result.current.bekleyenler).toHaveLength(1);
  });
});
