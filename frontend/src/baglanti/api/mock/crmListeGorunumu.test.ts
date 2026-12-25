// @vitest-environment node
/**
 * Kabul cümlesi: Aday, kişi ve kurum listesi pano, huni ve özet tabloyla açılır.
 * Grupları, sayıları ve oranları sunucu hesaplar ve yalnız görünen kayıtları sayar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const gruplar = async (liste: 'aday' | 'kisi' | 'kurum') =>
  (await api.GET('/crm/gruplar', { params: { query: { liste } } })).data;
const sayim = async (liste: 'aday' | 'kurum' | 'kisi') =>
  (await api.GET('/crm/sayim', { params: { query: { liste } } })).data;
const listeHunisi = async (liste: 'kisi' | 'kurum' | 'gorev') =>
  (await api.GET('/crm/liste-hunisi', { params: { query: { liste } } })).data;
const adimlar = (huni: Awaited<ReturnType<typeof listeHunisi>>) =>
  huni?.adimlar.map((a) => [a.kod, a.ad, a.ulasan_sayisi, a.ilk_adima_orani]);
const gorevGuncelle = (kod: string, durum: 'acik' | 'tamamlandi', surum: string) =>
  api.PATCH('/crm/gorevler/{kod}', { params: { path: { kod } }, body: { durum, surum } });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: liste görünümleri', () => {
  it('adayları duruma, kişileri kuruma, kurumları şehre göre gruplar', async () => {
    ornekRolSec('ortak');
    const aday = await gruplar('aday');
    expect(aday?.toplam).toBe(7);
    expect(aday?.gruplar.map((g) => [g.kod, g.ad, g.sayi])).toEqual([
      ['arama', 'Arama', 2],
      ['ilgi', 'İlgi', 3],
      ['tanisma', 'Kurulum', 1],
      ['abonelik', 'Abonelik', 0],
      ['firsat', 'Fırsat', 0],
      ['kapali', 'Kapalı', 1],
    ]);
    expect(aday?.gruplar[2]?.kayit_kodlari).toEqual(['ADY-0003']);
    const kisi = await gruplar('kisi');
    expect(kisi?.gruplar.map((g) => [g.ad, g.sayi])).toEqual([
      ['Akın Mobilya', 2],
      ['Demirtaş Lojistik', 1],
      ['Poyraz Gıda', 1],
      ['Yıldız Tekstil', 1],
      ['Kurumu olmayanlar', 1],
    ]);
    const kurum = await gruplar('kurum');
    expect(kurum?.gruplar.map((g) => [g.ad, g.sayi])).toEqual([
      ['Bursa', 1],
      ['Denizli', 1],
      ['İstanbul', 1],
      ['İzmir', 1],
    ]);
    ornekRolSec('sahip');
    expect((await gruplar('aday'))?.toplam).toBe(12);
    const gecersiz = await api
      .GET('/crm/gruplar', { params: { query: { liste: 'firsat' as 'aday' } } })
      .catch((e: unknown) => e);
    expect(gecersiz instanceof ApiHatasi && gecersiz.durum).toBe(400);
  });

  it('aday hunisinde sayıları ve geçiş oranlarını verir', async () => {
    ornekRolSec('ortak');
    const huni = (await api.GET('/crm/aday-hunisi')).data;
    expect(huni?.adimlar.map((a) => [a.kod, a.ad, a.ulasan_sayisi, a.gecis_orani])).toEqual([
      ['aday', 'Aday', 7, null],
      ['gorusuldu', 'Görüşüldü', 5, 0.7143],
      ['ilgileniyor', 'İlgileniyor', 1, 0.2],
      ['tanisma', 'Yayında', 0, 0],
      ['ucretli', 'Ücretli', 0, null],
    ]);
    expect([huni?.kayip_sayisi, huni?.donusum_orani]).toEqual([1, 0]);
    await api.POST('/crm/adaylar/{kod}/donustur', {
      params: { path: { kod: 'ADY-0003' } },
      body: { alanlar: { firsat_adi: 'Şahin paket', tutar: 1000 }, surum: '1' },
    });
    const sonra = (await api.GET('/crm/aday-hunisi')).data;
    // Fırsata dönüşen aday ilgilenen adaydır. Kurulum ve ödeme ayrı durumlardır.
    expect(sonra?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([7, 5, 1, 0, 0]);
    expect(sonra?.donusum_orani).toBe(0.1429);
  });

  it('adayları kaynak ve duruma, kurumları sektör ve şehre göre sayar', async () => {
    ornekRolSec('ortak');
    const aday = await sayim('aday');
    expect([aday?.satir_basligi, aday?.sutun_basligi, aday?.toplam]).toEqual([
      'Kaynak',
      'Durum',
      7,
    ]);
    expect(aday?.sutunlar.map((s) => s.ad)).toEqual([
      'Arama',
      'İlgi',
      'Kurulum',
      'Abonelik',
      'Fırsat',
      'Kapalı',
    ]);
    expect(aday?.satirlar.map((s) => [s.ad, s.hucreler.map((h) => h.sayi), s.toplam])).toEqual([
      ['Web formu', [2, 0, 0, 0, 0, 0], 2],
      ['Tavsiye', [0, 1, 0, 0, 0, 1], 2],
      ['Fuar', [0, 1, 1, 0, 0, 0], 2],
      ['Telefon', [0, 1, 0, 0, 0, 0], 1],
      ['Diğer', [0, 0, 0, 0, 0, 0], 0],
    ]);
    expect(aday?.sutun_toplamlari.map((h) => h.sayi)).toEqual([2, 3, 1, 0, 0, 1]);
    const kurum = await sayim('kurum');
    expect([kurum?.satir_basligi, kurum?.sutun_basligi, kurum?.toplam]).toEqual([
      'Sektör',
      'Şehir',
      4,
    ]);
    expect(kurum?.satirlar.find((s) => s.ad === 'Mobilya')?.toplam).toBe(1);
  });

  it('aday takvimi yalnız aday görevlerini gösterir', async () => {
    ornekRolSec('ortak');
    const hepsi = (await api.GET('/crm/takvim', { params: { query: { ay: '2026-11' } } })).data;
    const aday = (
      await api.GET('/crm/takvim', { params: { query: { ay: '2026-11', kayit_turu: 'aday' } } })
    ).data;
    const turler = aday?.gunler.flatMap((g) => g.olaylar.map((o) => o.kayit_turu)) ?? [];
    expect(turler.length).toBe(5);
    expect(new Set(turler)).toEqual(new Set(['aday']));
    expect(aday?.olay_sayisi).toBe(5);
    expect(hepsi?.olay_sayisi).toBeGreaterThan(5);
  });

  it('kişileri kurumunun şehrine ve sektörüne göre sayar, kurumsuz kişiyi ayrı yazar', async () => {
    ornekRolSec('ortak');
    const kisi = await sayim('kisi');
    expect([kisi?.satir_basligi, kisi?.sutun_basligi, kisi?.toplam]).toEqual([
      'Şehir',
      'Sektör',
      6,
    ]);
    expect(kisi?.sutunlar.map((s) => s.ad)).toEqual([
      'Gıda',
      'Lojistik',
      'Mobilya',
      'Tekstil',
      'Kurumu yok',
    ]);
    expect(kisi?.satirlar.map((s) => [s.ad, s.hucreler.map((h) => h.sayi), s.toplam])).toEqual([
      ['Bursa', [0, 0, 2, 0, 0], 2],
      ['Denizli', [0, 0, 0, 1, 0], 1],
      ['İstanbul', [0, 1, 0, 0, 0], 1],
      ['İzmir', [1, 0, 0, 0, 0], 1],
      ['Kurumu yok', [0, 0, 0, 0, 1], 1],
    ]);
    expect(kisi?.sutun_toplamlari.map((h) => h.sayi)).toEqual([1, 1, 2, 1, 1]);
    ornekRolSec('sahip');
    expect((await sayim('kisi'))?.toplam).toBe(11);
  });
});

describe('CRM örnek API: liste hunileri', () => {
  it('kişi hunisi ilişkinin nereye vardığını kişinin en ileri fırsatından sayar', async () => {
    ornekRolSec('ortak');
    const ortak = await listeHunisi('kisi');
    expect(ortak?.liste).toBe('kisi');
    expect(adimlar(ortak)).toEqual([
      ['kisi', 'Kişi', 6, 1],
      ['firsat', 'Fırsatı olan', 5, 0.8333],
      ['teklif', 'Teklif alan', 3, 0.5],
      ['kazanildi', 'Kazanılan', 1, 0.1667],
    ]);
    expect(ortak?.adimlar.map((a) => a.cumle)).toEqual([
      'Listenizde 6 kişi var.',
      '5 kişinin fırsatı var.',
      '3 kişi teklif aldı.',
      '1 kişiyle satış kazanıldı.',
    ]);
    expect(ortak?.cumle).toBe('6 kişinin 1 tanesiyle satış kazanıldı.');
    ornekRolSec('sahip');
    expect(adimlar(await listeHunisi('kisi'))).toEqual([
      ['kisi', 'Kişi', 11, 1],
      ['firsat', 'Fırsatı olan', 9, 0.8182],
      ['teklif', 'Teklif alan', 6, 0.5455],
      ['kazanildi', 'Kazanılan', 2, 0.1818],
    ]);
  });

  it('kaybedilen fırsat kişiyi ve kurumu yalnız “Fırsatı olan” adımında sayar', async () => {
    ornekRolSec('ortak');
    // KSI-0005 kişisinin tek fırsatı kaybedildi. Kişi teklif adımında sayılmaz.
    const once = await listeHunisi('kisi');
    expect(once?.adimlar[1]?.ulasan_sayisi).toBe(5);
    expect(once?.adimlar[2]?.ulasan_sayisi).toBe(3);
    // Kişinin fırsatı kazanılınca kişi son adıma ulaşır.
    await api.PATCH('/crm/firsatlar/{kod}', {
      params: { path: { kod: 'FRS-0002' } },
      body: { asama: 'kazanildi', surum: '1' },
    });
    const sonra = await listeHunisi('kisi');
    expect(sonra?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([6, 5, 4, 2]);
    expect(sonra?.cumle).toBe('6 kişinin 2 tanesiyle satış kazanıldı.');
    expect((await listeHunisi('kurum'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([4, 4, 4, 2]);
  });

  it('kurum hunisi kurumun en ileri fırsatını sayar', async () => {
    const sahip = await listeHunisi('kurum');
    expect(sahip?.liste).toBe('kurum');
    expect(adimlar(sahip)).toEqual([
      ['kurum', 'Kurum', 9, 1],
      ['firsat', 'Fırsatı olan', 8, 0.8889],
      ['teklif', 'Teklif alan', 6, 0.6667],
      ['kazanildi', 'Kazanılan', 2, 0.2222],
    ]);
    expect(sahip?.adimlar.map((a) => a.cumle)).toEqual([
      'Listenizde 9 kurum var.',
      '8 kurumun fırsatı var.',
      '6 kurum teklif aldı.',
      '2 kurumla satış kazanıldı.',
    ]);
    expect(sahip?.cumle).toBe('9 kurumun 2 tanesiyle satış kazanıldı.');
    ornekRolSec('ortak');
    expect(adimlar(await listeHunisi('kurum'))).toEqual([
      ['kurum', 'Kurum', 4, 1],
      ['firsat', 'Fırsatı olan', 4, 1],
      ['teklif', 'Teklif alan', 3, 0.75],
      ['kazanildi', 'Kazanılan', 1, 0.25],
    ]);
  });

  it('görev hunisi açılan, günü gelen, tamamlanan ve zamanında tamamlanan görevi sayar', async () => {
    const sahip = await listeHunisi('gorev');
    expect(adimlar(sahip)).toEqual([
      ['acilan', 'Açılan görev', 14, 1],
      ['gunu-gelen', 'Günü gelen', 8, 0.5714],
      ['tamamlanan', 'Tamamlanan', 1, 0.0714],
      ['zamaninda', 'Zamanında tamamlanan', 1, 0.0714],
    ]);
    expect(sahip?.adimlar.map((a) => a.cumle)).toEqual([
      '14 görev açıldı.',
      '8 görevin günü geldi.',
      'Günü gelen görevlerin 1 tanesi tamamlandı.',
      '1 görev gününde ya da daha önce tamamlandı.',
    ]);
    expect(sahip?.cumle).toBe('Günü gelen 8 görevin 1 tanesi tamamlandı.');
    ornekRolSec('ortak');
    expect((await listeHunisi('gorev'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([
      10, 6, 1, 1,
    ]);
  });

  it('geç tamamlanan görev zamanında sayılmaz, günü gelmeyen görev yalnız ilk adımda sayılır', async () => {
    ornekRolSec('ortak');
    // GRV-0002 görevinin günü 16 Kasım 2026 idi. Bugün 18 Kasım 2026. Görev geç tamamlanır.
    await gorevGuncelle('GRV-0002', 'tamamlandi', '1');
    expect((await listeHunisi('gorev'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([
      10, 6, 2, 1,
    ]);
    // GRV-0001 görevinin günü bugündür. Görev zamanında tamamlanır.
    await gorevGuncelle('GRV-0001', 'tamamlandi', '1');
    expect((await listeHunisi('gorev'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([
      10, 6, 3, 2,
    ]);
    // GRV-0003 görevinin günü 20 Kasım 2026. Günü gelmediği için yalnız ilk adımda sayılır.
    await gorevGuncelle('GRV-0003', 'tamamlandi', '1');
    expect((await listeHunisi('gorev'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([
      10, 6, 3, 2,
    ]);
    // Yeniden açılan görev tamamlanmış sayılmaz.
    await gorevGuncelle('GRV-0001', 'acik', '2');
    expect((await listeHunisi('gorev'))?.adimlar.map((a) => a.ulasan_sayisi)).toEqual([
      10, 6, 2, 1,
    ]);
  });

  it('kayıt yoksa oran boştur ve cümle bunu söyler, tanınmayan liste 400 döner', async () => {
    ornekRolSec('ag-lideri');
    const depo = crmDeposu();
    depo.kisiler = depo.kisiler.filter((k) => k.sahip_kodu !== 'istoc-cozum-03');
    const bos = await listeHunisi('kisi');
    expect(adimlar(bos)).toEqual([
      ['kisi', 'Kişi', 0, null],
      ['firsat', 'Fırsatı olan', 0, null],
      ['teklif', 'Teklif alan', 0, null],
      ['kazanildi', 'Kazanılan', 0, null],
    ]);
    expect(bos?.cumle).toBe('Henüz kişi yok.');
    const gecersiz = await api
      .GET('/crm/liste-hunisi', { params: { query: { liste: 'aday' as 'kisi' } } })
      .catch((e: unknown) => e);
    expect(gecersiz instanceof ApiHatasi && [gecersiz.durum, gecersiz.kod]).toEqual([
      400,
      'liste-gecersiz',
    ]);
  });
});
