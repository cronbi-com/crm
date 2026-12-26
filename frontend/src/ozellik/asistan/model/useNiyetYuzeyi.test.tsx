import { act, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '@/baglanti/api';
import type { AsistanPortu } from '@/baglanti/asistan';
import { asistanIleCiz, sahteAsistan, testOturumu } from '../test/ciz';
import { konusmaDeposu } from './konusmaDeposu';
import { useNiyetYuzeyi, type NiyetYuzeyiModeli } from './useNiyetYuzeyi';

/**
 * Kabul cümlesi: Niyet yüzeyi dört kipi ve kapsam düğmelerini gösterir.
 * "Sor" kipi soruyu kapsamla asistana gönderir ve cevabı konuşmaya yazar.
 * "Ara" kipi asistana gitmeden sayfaları bulur.
 */
let vm: NiyetYuzeyiModeli;
let testNo = 0;

/** Her test kendi numarasını verir. Önceki testin ağacı `vm` değerini değiştiremez. */
function Sonda({ no }: { no: number }) {
  const model = useNiyetYuzeyi();
  useEffect(() => {
    if (no === testNo) vm = model;
  });
  return <p>{model.yukleniyor ? 'yükleniyor' : 'hazır'}</p>;
}

beforeEach(() => {
  konusmaDeposu.sifirla();
  testNo += 1;
  // Yönlendirici ilk çizimi beklemeden yapar. Eski model okunmasın diye değer silinir.
  vm = undefined as unknown as NiyetYuzeyiModeli;
});

describe('useNiyetYuzeyi', () => {
  it('dört kipi Türkçe adlarıyla verir', async () => {
    asistanIleCiz(<Sonda no={testNo} />);
    await screen.findByText('hazır');
    expect(vm.kipler.map((k) => k.etiket)).toEqual(['Ara', 'Sor', 'Taslak hazırla', 'İşlem yap']);
    expect(vm.kip).toBe('sor');
  });

  it('rotadaki ay seçili ayın yerine geçer', async () => {
    asistanIleCiz(<Sonda no={testNo} />, {
      yol: '/hakedis/2026-10',
      rota: { yol: '/hakedis/$ay', kimlik: 'hakedis-ay' },
    });
    await waitFor(() => expect(vm.cipler[1]?.etiket).toBe('Ay: Ekim 2026'));
    expect(vm.cipler[0]?.etiket).toMatch(/^Sayfa: /);
  });

  it('kapsam düğmelerini ay ve ortakla kurar', async () => {
    asistanIleCiz(<Sonda no={testNo} />);
    await waitFor(() => expect(vm.cipler.map((c) => c.tur)).toEqual(['sayfa', 'ay', 'ortak']));
    expect(vm.cipler[1]?.etiket).toBe('Ay: Kasım 2026');
    expect(vm.cipler[2]?.etiket).toBe('Ortak: Seda Özdemir');
    expect(vm.cipler.every((c) => c.acik)).toBe(true);
  });

  it('soruyu kip ve kapsamla gönderir, cevabı konuşmaya yazar', async () => {
    const { port, sor } = sahteAsistan();
    asistanIleCiz(<Sonda no={testNo} />, { port });
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    await act(async () => {
      await vm.gonder('Bu ay ne kadar kazandım?');
    });
    expect(sor).toHaveBeenCalledWith(
      {
        metin: 'Bu ay ne kadar kazandım?',
        kip: 'sor',
        baglam: { ekranKimligi: 'bugun', ay: '2026-11', ortakKodu: 'istoc-cozum-05' },
      },
      { sinyal: expect.any(AbortSignal) },
    );
    const cevap = vm.mesajlar[1];
    expect(cevap?.durum).toBe('tamam');
    expect(cevap?.cevap?.adimlar[0]).toMatchObject({
      arac: 'ozet_getir',
      sonuc: expect.any(String),
    });
    expect(cevap?.cevap?.uretim).toBe('kural');
    expect(vm.konusmalar[0]?.baslik).toBe('Bu ay ne kadar kazandım?');
  });

  it('sonraki soru önceki çalışmanın kodunu ve açık CRM kaydını taşır', async () => {
    const { port, sor } = sahteAsistan([
      { tur: 'calisma_basladi', calismaKodu: 'calisma-1' },
      { tur: 'metin', parca: 'Tamam.' },
      { tur: 'bitti', sonuc: 'tamam' },
    ]);
    asistanIleCiz(<Sonda no={testNo} />, {
      port,
      yol: '/crm/adaylar/CRM-LEAD-2026-00001',
      rota: { yol: '/crm/adaylar/$adayKodu', kimlik: 'crm-aday' },
    });
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    for (const soru of ['İlk', 'İkinci']) {
      await act(async () => {
        await vm.gonder(soru);
      });
    }
    const [ilk, ikinci] = (sor.mock.calls as unknown[][]).map((c) => c[0]);
    expect(ilk).not.toHaveProperty('oncekiCalisma');
    expect(ikinci).toMatchObject({
      oncekiCalisma: 'calisma-1',
      baglam: { nesne: { tur: 'aday', kimlik: 'CRM-LEAD-2026-00001' } },
    });
  });

  it('kapatılan kapsam soruya gitmez', async () => {
    const { port, sor } = sahteAsistan();
    asistanIleCiz(<Sonda no={testNo} />, { port });
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    act(() => vm.cipDegistir('ay'));
    expect(vm.cipler[1]?.acik).toBe(false);
    await act(async () => {
      await vm.gonder('Soru');
    });
    expect(
      (sor.mock.calls[0] as unknown[] | undefined)?.[0] as Record<string, unknown>,
    ).toMatchObject({
      baglam: { ekranKimligi: 'bugun', ortakKodu: 'istoc-cozum-05' },
    });
    const ilkSoru = (sor.mock.calls[0] as unknown[] | undefined)?.[0] as { baglam: object };
    expect(ilkSoru.baglam).not.toHaveProperty('ay');
  });

  it('"Ara" kipi sayfaları bulur ve asistana gitmez', async () => {
    const { port, sor } = sahteAsistan();
    asistanIleCiz(<Sonda no={testNo} />, { port });
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    act(() => vm.kipSec('ara'));
    act(() => vm.metinDegistir('ödeme'));
    await act(async () => {
      await vm.gonder();
    });
    expect(sor).not.toHaveBeenCalled();
    expect(vm.aramaSonuclari?.map((s) => s.yol)).toContain('/odemeler');
  });

  it('müşteri adı yazılınca kip ne olursa olsun CRM kayıtlarını bulur', async () => {
    const istek = vi.spyOn(globalThis, 'fetch').mockImplementation((girdi) => {
      const adres = new URL(girdi instanceof Request ? girdi.url : String(girdi));
      const bulundu = adres.pathname.endsWith('/crm/ara') && adres.searchParams.get('q') === 'akın';
      const sonuclar = bulundu
        ? [{ tur: 'kurum', kod: 'KRM-0001', ad: 'Akın Mobilya', aciklama: 'Bursa' }]
        : [];
      return Promise.resolve(
        Response.json({ sonuclar, toplam: sonuclar.length, turler: [] }, { status: 200 }),
      );
    });
    try {
      const { port, sor } = sahteAsistan();
      const kayitAra = vi.fn(() => Promise.resolve([]));
      asistanIleCiz(<Sonda no={testNo} />, { port: { ...port, kayitAra } });
      await waitFor(() => expect(vm.cipler).toHaveLength(3));
      expect(vm.kip).toBe('sor');
      act(() => vm.metinDegistir('akın'));
      await waitFor(() => expect(vm.yazilanKayitlar.map((k) => k.kimlik)).toEqual(['KRM-0001']));
      expect(vm.yazilanKayitlar[0]?.adres).toBe('/crm/kurumlar/KRM-0001');
      // Enter yine soruyu gönderir. Liste yalnız bağlantıdır.
      expect(vm.kayitOnerileri).toEqual([]);
      act(() => vm.metinDegistir('Bu ay ne kadar kazandım?'));
      await waitFor(() => expect(vm.yazilanKayitlar).toEqual([]));
      act(() => vm.kipSec('ara'));
      act(() => vm.metinDegistir('akın'));
      await waitFor(() => expect(vm.kayitOnerileri.map((k) => k.kimlik)).toEqual(['KRM-0001']));
      expect(vm.yazilanKayitlar).toEqual([]);
      expect(sor).not.toHaveBeenCalled();
    } finally {
      istek.mockRestore();
    }
  });

  it('kutu boşken son açılan kayıtları gösterir, seçilen türde arar', async () => {
    const aranan: string[] = [];
    const istek = vi.spyOn(globalThis, 'fetch').mockImplementation((girdi) => {
      const adres = new URL(girdi instanceof Request ? girdi.url : String(girdi));
      const kurum = { tur: 'kurum', kod: 'KRM-0001', ad: 'Akın Mobilya', aciklama: 'Bursa' };
      const kisi = { tur: 'kisi', kod: 'KSI-0001', ad: 'Ayşe Akın', aciklama: 'Müdür' };
      if (adres.pathname.endsWith('/crm/son-bakilanlar')) {
        return Promise.resolve(Response.json({ kayitlar: [kurum, kisi] }));
      }
      aranan.push(adres.searchParams.get('tur') ?? 'hepsi');
      return Promise.resolve(Response.json({ sonuclar: [kisi], toplam: 1, turler: [] }));
    });
    try {
      const { port } = sahteAsistan();
      const kayitAra = vi.fn(() => Promise.resolve([]));
      asistanIleCiz(<Sonda no={testNo} />, { port: { ...port, kayitAra } });
      const kodlar = () => vm.sonBakilanlar.map((k) => k.kimlik);
      await waitFor(() => expect(kodlar()).toEqual(['KRM-0001', 'KSI-0001']));
      expect(vm.kayitTuruSecilir).toBe(false);
      act(() => vm.kipSec('ara'));
      await waitFor(() => expect(vm.kayitTuruSecilir).toBe(true));
      act(() => vm.kayitTuruSec('kisi'));
      await waitFor(() => expect(kodlar()).toEqual(['KSI-0001']));
      act(() => vm.metinDegistir('akın'));
      await waitFor(() => expect(vm.kayitOnerileri.map((k) => k.kimlik)).toEqual(['KSI-0001']));
      expect(kodlar()).toEqual([]);
      expect(aranan).toEqual(['kisi']);
      // Tür seçiliyken ortak ve ödeme gibi öteki kayıtlar aranmaz.
      expect(kayitAra).not.toHaveBeenCalled();
      act(() => vm.metinDegistir(''));
      await waitFor(() => expect(kodlar()).toEqual(['KSI-0001']));
    } finally {
      istek.mockRestore();
    }
  });

  it('müşteri kayıtlarını göremeyen kullanıcı tür seçimi ve son kayıt görmez', async () => {
    const istek = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(Response.json({ kod: 'yetki-yok', mesaj: 'Yok.' }, { status: 403 })),
      );
    try {
      const { port } = sahteAsistan();
      asistanIleCiz(<Sonda no={testNo} />, {
        port: { ...port, kayitAra: () => Promise.resolve([]) },
      });
      await waitFor(() => expect(istek).toHaveBeenCalled());
      act(() => vm.kipSec('ara'));
      await waitFor(() => expect(vm.kip).toBe('ara'));
      expect(vm.kayitTuruSecilir).toBe(false);
      expect(vm.sonBakilanlar).toEqual([]);
    } finally {
      istek.mockRestore();
    }
  });

  it('oturum gelmeden önceki konuşma yeni oturumda görünmez', async () => {
    konusmaDeposu.oturumAyarla('baska@ornek.com|istoc|sahip');
    konusmaDeposu.kaydet({
      konusmalar: [{ kimlik: 'onceki', no: 1, baslik: 'Önceki kişinin sorusu' }],
      aktif: 'onceki',
    });
    asistanIleCiz(<Sonda no={testNo} />);
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    expect(vm.mesajlar).toEqual([]);
    expect(vm.konusmalar.map((k) => k.baslik)).not.toContain('Önceki kişinin sorusu');
  });

  it('kipli öneri kipi de seçer', async () => {
    const { port, sor } = sahteAsistan();
    asistanIleCiz(<Sonda no={testNo} />, { port, oturum: testOturumu('sahip') });
    await waitFor(() => expect(vm.oneriler).toHaveLength(2));
    await act(async () => {
      await vm.oneriSec(vm.oneriler[1] as (typeof vm.oneriler)[number]);
    });
    expect(vm.kip).toBe('taslak');
    expect(
      (sor.mock.calls[0] as unknown[] | undefined)?.[0] as Record<string, unknown>,
    ).toMatchObject({ kip: 'taslak' });
  });

  it('cevap alınamazsa mesaj hata olur', async () => {
    const port = {
      oneriler: () => Promise.resolve([]),
      // eslint-disable-next-line require-yield
      sor: async function* () {
        throw new Error('ağ');
      },
    };
    asistanIleCiz(<Sonda no={testNo} />, { port });
    // Oturum gelince depo yeni oturuma geçer. Soru bundan sonra sorulur.
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    await act(async () => {
      await vm.gonder('Soru');
    });
    expect(vm.mesajlar[1]?.durum).toBe('hata');
    expect(vm.yukleniyor).toBe(false);
  });

  it('boş metni göndermez', async () => {
    const { port, sor } = sahteAsistan();
    asistanIleCiz(<Sonda no={testNo} />, { port });
    await screen.findByText('hazır');
    await act(async () => {
      await vm.gonder('   ');
    });
    expect(sor).not.toHaveBeenCalled();
  });

  it('sunucunun hata mesajını mesajda tutar', async () => {
    const port = {
      oneriler: () => Promise.resolve([]),
      // eslint-disable-next-line require-yield
      sor: async function* () {
        throw new ApiHatasi('oturum-yok', 'Oturumunuz kapalı. Lütfen giriş yapın.', 401);
      },
    };
    asistanIleCiz(<Sonda no={testNo} />, { port });
    // Oturum gelince depo yeni oturuma geçer. Soru bundan sonra sorulur.
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    await act(async () => {
      await vm.gonder('Soru');
    });
    expect(vm.mesajlar[1]?.hataMetni).toBe('Oturumunuz kapalı. Lütfen giriş yapın.');
  });

  it('durdur cevabı keser ve mesajı durduruldu diye işaretler', async () => {
    let alinanSinyal: AbortSignal | undefined;
    const port: AsistanPortu = {
      oneriler: () => Promise.resolve([]),
      async *sor(_soru, secenekler) {
        alinanSinyal = secenekler?.sinyal;
        yield { tur: 'metin', parca: 'Yarım ' };
        await new Promise<void>((_coz, ret) => {
          alinanSinyal?.addEventListener('abort', () => ret(alinanSinyal?.reason));
        });
        yield { tur: 'bitti' };
      },
    };
    asistanIleCiz(<Sonda no={testNo} />, { port });
    await waitFor(() => expect(vm.cipler).toHaveLength(3));
    let gonderim: Promise<void> | undefined;
    act(() => {
      gonderim = vm.gonder('Uzun soru');
    });
    await waitFor(() => expect(vm.yukleniyor).toBe(true));
    await act(async () => {
      vm.durdur();
      await gonderim;
    });
    expect(alinanSinyal?.aborted).toBe(true);
    expect(vm.yukleniyor).toBe(false);
    expect(vm.mesajlar[1]?.durum).toBe('hata');
    expect(vm.mesajlar[1]?.hataMetni).toBe('Cevap durduruldu.');
  });
});
