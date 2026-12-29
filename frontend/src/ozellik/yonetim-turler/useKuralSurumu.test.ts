/**
 * Kabul cümlesi: Sahip taslak kural sürümünün bloklarını sırayla görür.
 * Sahip blokları taşır, çıkarır, ekler ve ayarlarını değiştirir. Her değişiklik bir PUT isteğidir.
 * Sahip önce senaryoyu çalıştırır, sonra taslağı yayınlar.
 * Onaylı sürüm değişmez. Sahip onaylı sürümden yeni taslak açar.
 * Muhasebe ve operasyon yalnız okur.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type {
  KuralBlogu,
  KuralBloguTanimi,
  KuralSeti,
  KuralSetiOzeti,
  OrtakTuruAyrintisi,
  TaslakIstegi,
} from './sorgular';
import { hazirlikAdimlari, kuralAnaEylemi, useKuralSurumu } from './useKuralSurumu';

const API = '*/api/v1';

const TAKIP_SEMASI = {
  type: 'object',
  properties: { gecerlilik_ay: { type: 'integer', title: 'Geçerlilik süresi (ay)', default: 6 } },
};

function blok(sira: number, tur: KuralBlogu['tur'], ayarlar: Record<string, unknown>): KuralBlogu {
  return { sira, tur, ad: tur, aciklama: `${tur} özeti`, ayar_semasi: TAKIP_SEMASI, ayarlar };
}

function kuralSeti(degisen: Partial<KuralSeti> = {}): KuralSeti {
  return {
    tur: 'cozum-ortagi',
    surum: 2,
    durum: 'taslak',
    yururluk_tarihi: '2027-01-01',
    aciklama: 'Taslak',
    degisiklikler: ['Ödeme takvimi eklendi.'],
    bloklar: [
      blok(1, 'takip-suresi', { gecerlilik_ay: 6 }),
      blok(2, 'taban-oran', { kapatir: 0.15 }),
      blok(3, 'kota', { uygulama: 'tum_ciroya' }),
    ],
    duzenleyebilir: true,
    son_senaryo_no: null,
    yayin_engeli: 'Önce senaryoyu çalıştırın.',
    gecmis: [],
    odeme_takvimi: null,
    ...degisen,
  };
}

function ozet(surum: number, durum: KuralSetiOzeti['durum']): KuralSetiOzeti {
  return { tur: 'cozum-ortagi', surum, durum, yururluk_tarihi: '2024-05-01', aciklama: '' };
}

function turAyrintisi(
  kural_setleri: KuralSetiOzeti[] = [ozet(2, 'taslak'), ozet(1, 'yururlukte')],
  duzenleyebilir = true,
): OrtakTuruAyrintisi {
  return {
    duzenleyebilir,
    kural_setleri,
    tur: {
      kod: 'cozum-ortagi',
      ad: 'Çözüm ortağı',
      aciklama: '',
      katkilar: ['kapatir'],
      odeme_bicimi: 'nakit',
      alan_semasi: {},
      gecerli_kural_seti: ozet(1, 'yururlukte'),
      vergi_profili: 'fatura',
      gorunurluk_politikasi: {
        alt_seviye_sayisi: 0,
        ad_gorunur: false,
        toplam_gorunur: false,
        musteri_adi_gorunur: false,
        aciklama: '',
      },
      ortak_sayisi: 0,
    },
  };
}

const KATALOG: KuralBloguTanimi[] = [
  { tur: 'takip-suresi', ad: 'Takip süresi', gorev: 'Takip görevi.', ayar_semasi: TAKIP_SEMASI },
  { tur: 'taban-oran', ad: 'Taban oran', gorev: 'Oran görevi.', ayar_semasi: {} },
  { tur: 'kota', ad: 'Kota', gorev: 'Kota görevi.', ayar_semasi: {} },
  {
    tur: 'geri-alma',
    ad: 'Geri alma',
    gorev: 'Geri alma görevi.',
    ayar_semasi: {
      type: 'object',
      properties: { iade_edilen_odeme: { type: 'string', default: 'hakedis_dogmaz' } },
    },
  },
  { tur: 'kosullu-kural', ad: 'Koşullu kural', gorev: 'Koşul görevi.', ayar_semasi: {} },
];

interface Kayit {
  put: TaslakIstegi[];
  patch: unknown[];
  senaryo: unknown[];
}

function sunucuyuKur({
  kural = kuralSeti(),
  tur = turAyrintisi(),
}: { kural?: KuralSeti; tur?: OrtakTuruAyrintisi } = {}): Kayit {
  const kayit: Kayit = { put: [], patch: [], senaryo: [] };
  let simdiki = kural;
  sunucu.use(
    http.get(`${API}/turler/:tur`, () => HttpResponse.json(tur)),
    http.get(`${API}/kural-bloklari`, () => HttpResponse.json({ bloklar: KATALOG })),
    http.get(`${API}/turler/:tur/kurallar/:surum`, () => HttpResponse.json(simdiki)),
    http.put(`${API}/turler/:tur/kurallar/:surum`, async ({ request }) => {
      const govde = (await request.json()) as TaslakIstegi;
      kayit.put.push(govde);
      simdiki = {
        ...simdiki,
        yururluk_tarihi: govde.yururluk_tarihi,
        son_senaryo_no: null,
        bloklar: govde.bloklar.map((b, i) => ({
          ...blok(i + 1, b.tur, b.ayarlar),
          aciklama: `Yeni özet ${i + 1}`,
        })),
      };
      return HttpResponse.json(simdiki);
    }),
    http.patch(`${API}/turler/:tur/kurallar/:surum`, async ({ request }) => {
      kayit.patch.push(await request.json());
      simdiki = { ...simdiki, durum: 'onayli', duzenleyebilir: false, yayin_engeli: null };
      return HttpResponse.json(simdiki);
    }),
    http.post(`${API}/senaryolar`, async ({ request }) => {
      kayit.senaryo.push(await request.json());
      return HttpResponse.json({ no: 'S-0003' }, { status: 201 });
    }),
  );
  return kayit;
}

function sarmalayici() {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: istemci }, children);
}

async function ac(git = vi.fn(), surum = '2') {
  const sonuc = renderHook(() => useKuralSurumu({ tur: 'cozum-ortagi', surum, git }), {
    wrapper: sarmalayici(),
  });
  await waitFor(() => expect(sonuc.result.current.durum.tur).toBe('hazir'));
  return sonuc;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => sunucu.resetHandlers());
afterAll(() => sunucu.close());

describe('kuralAnaEylemi', () => {
  it('düzenlenebilir taslakta senaryo yoksa senaryoyu, varsa yayını seçer', () => {
    expect(kuralAnaEylemi(kuralSeti(), turAyrintisi())).toBe('senaryo');
    expect(
      kuralAnaEylemi(kuralSeti({ son_senaryo_no: 'S-0001', yayin_engeli: null }), turAyrintisi()),
    ).toBe('yayinla');
  });

  it('senaryo varken başka bir yayın engeli varsa yayın düğmesi vermez', () => {
    const engelli = kuralSeti({
      son_senaryo_no: 'S-0001',
      yururluk_tarihi: null,
      yayin_engeli: 'Önce yürürlük tarihini seçin.',
    });
    expect(kuralAnaEylemi(engelli, turAyrintisi())).toBeNull();
  });

  it('onaylı sürümde açık taslak yoksa yeni taslak açar, varsa ana eylem yoktur', () => {
    const onayli = kuralSeti({ surum: 1, durum: 'yururlukte', duzenleyebilir: false });
    expect(kuralAnaEylemi(onayli, turAyrintisi([ozet(1, 'yururlukte')]))).toBe('yeniTaslak');
    expect(kuralAnaEylemi(onayli, turAyrintisi())).toBeNull();
  });

  it('salt okunur rolde ana eylem yoktur', () => {
    const okunur = kuralSeti({ duzenleyebilir: false });
    expect(kuralAnaEylemi(okunur, turAyrintisi(undefined, false))).toBeNull();
    const onayli = kuralSeti({ surum: 1, durum: 'yururlukte', duzenleyebilir: false });
    expect(kuralAnaEylemi(onayli, turAyrintisi([ozet(1, 'yururlukte')], false))).toBeNull();
  });
});

describe('hazirlikAdimlari', () => {
  it('blok, tarih ve senaryo durumuna göre dört adımı işaretler', () => {
    expect(hazirlikAdimlari(kuralSeti()).map((a) => a.durum)).toEqual([
      'yapildi',
      'yapildi',
      'siradaki',
      'bekliyor',
    ]);
    expect(
      hazirlikAdimlari(kuralSeti({ son_senaryo_no: 'S-0001', yururluk_tarihi: null })).map((a) => [
        a.metin,
        a.durum,
      ]),
    ).toEqual([
      ['Blokları ve ayarları kaydedin.', 'yapildi'],
      ['Yürürlük tarihini seçin.', 'siradaki'],
      ['Senaryoyu çalıştırın.', 'yapildi'],
      ['Taslağı yayınlayın.', 'bekliyor'],
    ]);
    expect(hazirlikAdimlari(kuralSeti({ bloklar: [] }))[0]?.durum).toBe('siradaki');
  });
});

describe('useKuralSurumu', () => {
  it('taslağın durum cümlesini, bloklarını ve katalog görevini hazırlar', async () => {
    sunucuyuKur();
    const { result } = await ac();
    const v = result.current;
    expect(v.surum?.yururlukCumlesi).toBe(
      'Bu taslak yayınlanırsa 1 Ocak 2027 Cuma günü yürürlüğe girer.',
    );
    expect(v.bloklar.map((b) => b.anahtar)).toEqual(['takip-suresi#0', 'taban-oran#0', 'kota#0']);
    expect(v.bloklar.map((b) => [b.sira, b.aciklama, b.gorev])).toEqual([
      [1, 'takip-suresi özeti', 'Takip görevi.'],
      [2, 'taban-oran özeti', 'Oran görevi.'],
      [3, 'kota özeti', 'Kota görevi.'],
    ]);
    expect(v.duzenlenebilir).toBe(true);
    expect(v.saltOkunurNedeni).toBeNull();
    expect(v.anaEylem).toBe('senaryo');
    expect(v.yayinEngeli).toBe('Önce senaryoyu çalıştırın.');
  });

  it('bloğu taşıyınca bütün listeyi yeni sırayla gönderir ve yeni özeti gösterir', async () => {
    const kayit = sunucuyuKur();
    const { result } = await ac();
    await act(() => result.current.bloguTasi(2, 'yukari'));
    expect(kayit.put[0]).toEqual({
      yururluk_tarihi: '2027-01-01',
      bloklar: [
        { tur: 'takip-suresi', ayarlar: { gecerlilik_ay: 6 } },
        { tur: 'kota', ayarlar: { uygulama: 'tum_ciroya' } },
        { tur: 'taban-oran', ayarlar: { kapatir: 0.15 } },
      ],
    });
    await waitFor(() => expect(result.current.bloklar[0]?.aciklama).toBe('Yeni özet 1'));
  });

  it('bloğu çıkarınca onu listeden atar', async () => {
    const kayit = sunucuyuKur();
    const { result } = await ac();
    await act(() => result.current.bloguCikar(0));
    expect(kayit.put[0]?.bloklar.map((b) => b.tur)).toEqual(['taban-oran', 'kota']);
  });

  it('blok eklerken şemanın default değerlerini kullanır', async () => {
    const kayit = sunucuyuKur();
    const { result } = await ac();
    await act(() => result.current.bloguEkle('geri-alma'));
    expect(kayit.put[0]?.bloklar.at(-1)).toEqual({
      tur: 'geri-alma',
      ayarlar: { iade_edilen_odeme: 'hakedis_dogmaz' },
    });
  });

  it('eklenmiş blokları seçimde kapatır, koşullu kuralı açık bırakır', async () => {
    sunucuyuKur({
      kural: kuralSeti({ bloklar: [blok(1, 'kota', {}), blok(2, 'kosullu-kural', {})] }),
    });
    const { result } = await ac();
    expect(result.current.eklenebilirBloklar.map((b) => [b.tur, b.devreDisi])).toEqual([
      ['takip-suresi', false],
      ['taban-oran', false],
      ['kota', true],
      ['geri-alma', false],
      ['kosullu-kural', false],
    ]);
  });

  it('ayarları kaydedince yalnız o bloğun ayarlarını değiştirir', async () => {
    const kayit = sunucuyuKur();
    const { result } = await ac();
    let hata: string | null = 'yok';
    await act(async () => {
      hata = await result.current.ayarlariKaydet(0, { gecerlilik_ay: 9 });
    });
    expect(hata).toBeNull();
    expect(kayit.put[0]?.bloklar[0]).toEqual({
      tur: 'takip-suresi',
      ayarlar: { gecerlilik_ay: 9 },
    });
    expect(kayit.put[0]?.bloklar[1]).toEqual({ tur: 'taban-oran', ayarlar: { kapatir: 0.15 } });
  });

  it('ayar kaydı reddedilirse sunucunun mesajını döner', async () => {
    sunucuyuKur();
    sunucu.use(
      http.put(`${API}/turler/:tur/kurallar/:surum`, () =>
        HttpResponse.json(
          { kod: 'ayar-gecersiz', mesaj: 'Geçerlilik süresi en çok 36 ay olabilir.' },
          { status: 400 },
        ),
      ),
    );
    const { result } = await ac();
    let hata: string | null = null;
    await act(async () => {
      hata = await result.current.ayarlariKaydet(0, { gecerlilik_ay: 99 });
    });
    expect(hata).toBe('Geçerlilik süresi en çok 36 ay olabilir.');
  });

  it('yürürlük tarihini blokları koruyarak kaydeder', async () => {
    const kayit = sunucuyuKur();
    const { result } = await ac();
    await act(() => result.current.tarihiKaydet('2027-02-01'));
    expect(kayit.put[0]?.yururluk_tarihi).toBe('2027-02-01');
    expect(kayit.put[0]?.bloklar).toHaveLength(3);
  });

  it('senaryoyu çalıştırır ve senaryo ekranına gider', async () => {
    const kayit = sunucuyuKur();
    const git = vi.fn();
    const { result } = await ac(git);
    await act(() => result.current.senaryoyuCalistir());
    expect(kayit.senaryo).toEqual([{ tur: 'cozum-ortagi', surum: 2 }]);
    expect(git).toHaveBeenCalledWith('/yonetim/senaryolar/S-0003');
  });

  it('taslağı yayınlar, sonra sayfa salt okunur olur', async () => {
    const kayit = sunucuyuKur({
      kural: kuralSeti({ son_senaryo_no: 'S-0001', yayin_engeli: null }),
    });
    const { result } = await ac();
    expect(result.current.anaEylem).toBe('yayinla');
    expect(result.current.sonSenaryoNo).toBe('S-0001');
    await act(() => result.current.yayinla());
    expect(kayit.patch).toEqual([{ durum: 'onayli' }]);
    await waitFor(() => expect(result.current.yayinlandi).toBe(2));
    expect(result.current.duzenlenebilir).toBe(false);
    expect(result.current.saltOkunurNedeni).toBe('onayli');
  });

  it('yayın reddedilirse sunucunun cümlesini gösterir', async () => {
    sunucuyuKur({ kural: kuralSeti({ son_senaryo_no: 'S-0001', yayin_engeli: null }) });
    sunucu.use(
      http.patch(`${API}/turler/:tur/kurallar/:surum`, () =>
        HttpResponse.json(
          { kod: 'yayin-engeli', mesaj: 'Yürürlük tarihini seçin.' },
          { status: 409 },
        ),
      ),
    );
    const { result } = await ac();
    await act(() => result.current.yayinla());
    expect(result.current.yayinHatasi).toBe('Yürürlük tarihini seçin.');
    expect(result.current.yayinlandi).toBeNull();
  });

  it('onaylı sürümde açık taslağı gösterir ve yazma eylemi vermez', async () => {
    sunucuyuKur({
      kural: kuralSeti({
        surum: 1,
        durum: 'yururlukte',
        duzenleyebilir: false,
        yururluk_tarihi: '2024-05-01',
      }),
    });
    const { result } = await ac(vi.fn(), '1');
    expect(result.current.surum?.yururlukCumlesi).toBe(
      'Bu sürüm 1 Mayıs 2024 Çarşamba gününden beri geçerli.',
    );
    expect(result.current.saltOkunurNedeni).toBe('onayli');
    expect(result.current.acikTaslak).toBe(2);
    expect(result.current.anaEylem).toBeNull();
    expect(result.current.hazirlik).toBeNull();
  });

  it('onaylı sürümden yeni taslak açar ve taslağa gider', async () => {
    sunucuyuKur({
      kural: kuralSeti({ surum: 1, durum: 'yururlukte', duzenleyebilir: false }),
      tur: turAyrintisi([ozet(1, 'yururlukte')]),
    });
    const istenen: string[] = [];
    sunucu.use(
      http.post(`${API}/turler/:tur/kurallar/:surum`, ({ params }) => {
        istenen.push(String(params.surum));
        return HttpResponse.json(kuralSeti({ surum: 2 }), { status: 201 });
      }),
    );
    const git = vi.fn();
    const { result } = await ac(git, '1');
    expect(result.current.anaEylem).toBe('yeniTaslak');
    await act(() => result.current.yeniTaslakAc());
    expect(istenen).toEqual(['1']);
    expect(git).toHaveBeenCalledWith('/yonetim/turler/cozum-ortagi/kurallar/2');
  });

  it('salt okunur rolde nedeni rol olarak verir', async () => {
    sunucuyuKur({
      kural: kuralSeti({ duzenleyebilir: false }),
      tur: turAyrintisi(undefined, false),
    });
    const { result } = await ac();
    expect(result.current.saltOkunurNedeni).toBe('rol');
    expect(result.current.duzenlenebilir).toBe(false);
    expect(result.current.anaEylem).toBeNull();
  });

  it('geçersiz sürüm numarasında bulunamadı durumuna geçer', async () => {
    sunucuyuKur();
    const { result } = renderHook(
      () => useKuralSurumu({ tur: 'cozum-ortagi', surum: 'abc', git: vi.fn() }),
      { wrapper: sarmalayici() },
    );
    await waitFor(() => expect(result.current.durum.tur).toBe('bulunamadi'));
  });

  it('403 yanıtında yasak durumuna geçer', async () => {
    sunucu.use(
      http.get(`${API}/turler/:tur/kurallar/:surum`, () =>
        HttpResponse.json(
          { kod: 'yetki-yok', mesaj: 'Bu bilgiyi görme izniniz yok.' },
          { status: 403 },
        ),
      ),
      http.get(`${API}/turler/:tur`, () =>
        HttpResponse.json(
          { kod: 'yetki-yok', mesaj: 'Bu bilgiyi görme izniniz yok.' },
          { status: 403 },
        ),
      ),
    );
    const { result } = renderHook(
      () => useKuralSurumu({ tur: 'cozum-ortagi', surum: '2', git: vi.fn() }),
      { wrapper: sarmalayici() },
    );
    await waitFor(() =>
      expect(result.current.durum).toEqual({
        tur: 'yasak',
        mesaj: 'Bu bilgiyi görme izniniz yok.',
      }),
    );
  });
});
