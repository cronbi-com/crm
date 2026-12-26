// @vitest-environment node
/**
 * Kabul cümlesi: Görev, destek talebi, kurum ve kişi listeleri yeni görünümlerle açılır.
 * Grupları, sayıları, takvim günlerini ve çizelge hücrelerini sunucu hesaplar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const cizelge = async (liste: 'gorev' | 'talep' | 'kurum' | 'kisi', hafta?: string) =>
  (
    await api.GET('/crm/is-cizelgesi', {
      params: { query: { liste, ...(hafta ? { hafta } : {}) } },
    })
  ).data;
const dolu = (satir: { hucreler: { tarih: string; isaret: string; metin: string }[] }) =>
  satir.hucreler
    .filter((h) => h.isaret !== 'bos')
    .map((h) => [h.tarih.slice(8), h.isaret, h.metin]);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: görev görünümleri', () => {
  it('görevleri pano sütunlarına ayırır ve sorumluya göre sayar', async () => {
    ornekRolSec('ortak');
    const gruplar = (await api.GET('/crm/gruplar', { params: { query: { liste: 'gorev' } } })).data;
    expect(gruplar?.gruplar.map((g) => [g.kod, g.ad, g.sayi])).toEqual([
      ['gecikti', 'Gecikmiş', 2],
      ['bugun', 'Bugün', 3],
      ['sonra', 'Sonra', 4],
      ['tamamlandi', 'Tamamlandı', 1],
    ]);
    expect(gruplar?.gruplar[0]?.kayit_kodlari).toEqual(['GRV-0002', 'GRV-0007']);
    expect(gruplar?.toplam).toBe(10);

    ornekRolSec('sahip');
    const sayim = (await api.GET('/crm/sayim', { params: { query: { liste: 'gorev' } } })).data;
    expect([sayim?.satir_basligi, sayim?.sutun_basligi]).toEqual(['Sorumlu', 'Durum']);
    expect(sayim?.sutunlar.map((s) => s.ad)).toEqual(['Gecikmiş', 'Bugün', 'Sonra', 'Tamamlandı']);
    expect(sayim?.toplam).toBe(14);
    expect(sayim?.satirlar).toHaveLength(3);
    expect(sayim?.sutun_toplamlari.map((h) => h.sayi)).toEqual([3, 4, 6, 1]);
  });

  it('görev satırı sorumlunun adını taşır', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/gorevler');
    const gorev = data?.gorevler.find((g) => g.kod === 'GRV-0012');
    expect(gorev?.sorumlu_adi).toBeTruthy();
    expect(new Set(data?.gorevler.map((g) => g.sorumlu_adi)).size).toBe(3);
  });

  it('pano bırakması yalnız sunucunun izin verdiği değişikliği yapar', async () => {
    ornekRolSec('ortak');
    const tasi = (kod: string, grup: 'gecikti' | 'bugun' | 'sonra' | 'tamamlandi', surum: string) =>
      api.PATCH('/crm/gorevler/{kod}', { params: { path: { kod } }, body: { grup, surum } });
    const tamam = await tasi('GRV-0002', 'tamamlandi', '1');
    expect(tamam.data).toMatchObject({ durum: 'tamamlandi', surum: '2' });
    // Yanlış tamamlanan görev "Gecikmiş" sütununa bırakılınca eski günüyle yeniden açılır.
    const acik = await tasi('GRV-0002', 'gecikti', '2');
    expect(acik.data).toMatchObject({ durum: 'acik', zaman: 'gecikti', surum: '3' });
    // Aynı sütuna bırakmak bir şey değiştirmez.
    expect((await tasi('GRV-0002', 'gecikti', '3')).data?.surum).toBe('3');
    // Sütun görevin gününü değiştirir. Görev geçmiş bir güne taşınmaz.
    expect((await tasi('GRV-0002', 'bugun', '3')).data?.bitis_tarihi).toBe('2026-11-18');
    expect((await tasi('GRV-0002', 'sonra', '4')).data?.bitis_tarihi).toBe('2026-11-19');
    const ret = await hataAl(tasi('GRV-0002', 'gecikti', '5'));
    expect([ret.durum, ret.kod, ret.message]).toEqual([
      409,
      'gun-gecmis',
      'Görev geçmiş bir güne taşınamaz. Kartı “Bugün” ya da “Sonra” sütununa bırakın.',
    ]);
    const gecersiz = await hataAl(
      api.PATCH('/crm/gorevler/{kod}', {
        params: { path: { kod: 'GRV-0002' } },
        body: { grup: 'yarin' as 'sonra', surum: '5' },
      }),
    );
    expect([gecersiz.durum, gecersiz.kod]).toEqual([400, 'grup-gecersiz']);
  });

  it('görev takvimi yalnız görevleri, görev çizelgesi haftanın görevlerini verir', async () => {
    ornekRolSec('ortak');
    const takvim = (
      await api.GET('/crm/takvim', { params: { query: { ay: '2026-11', olay: 'gorev' } } })
    ).data;
    const turler = new Set(takvim?.gunler.flatMap((g) => g.olaylar.map((o) => o.tur)));
    expect([...turler]).toEqual(['gorev']);
    expect(takvim?.olay_sayisi).toBe(9);

    const hafta = await cizelge('gorev');
    expect(hafta).toMatchObject({
      liste: 'gorev',
      hafta_baslangici: '2026-11-16',
      onceki_hafta: '2026-11-09',
      sonraki_hafta: '2026-11-23',
      cumle: 'Bu hafta 7 açık görevin günü var.',
    });
    expect(hafta?.gunler.filter((g) => g.bugun).map((g) => g.tarih)).toEqual(['2026-11-18']);
    expect(hafta?.satirlar[0]).toMatchObject({
      anahtar: 'GRV-0002',
      ad: 'Fiyat listesini gönderin.',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0002',
      cumle: 'Görevin günü 16 Kasım 2026 Pazartesi. Kayıt: Mehmet Öztürk.',
    });
    expect(dolu(hafta?.satirlar[0] ?? { hucreler: [] })).toEqual([['16', 'gun', 'Günü']]);
    expect((await cizelge('gorev', '2026-12-07'))?.cumle).toBe(
      'Bu hafta günü gelen açık görev yok.',
    );
    expect((await hataAl(cizelge('gorev', '2026-11-17'))).kod).toBe('hafta-gecersiz');
    expect((await hataAl(cizelge('firsat' as 'gorev'))).kod).toBe('liste-gecersiz');
  });
});

describe('CRM örnek API: destek görünümleri', () => {
  it('talepleri durum hunisine dizer', async () => {
    const { data } = await api.GET('/crm/destek/huni');
    expect(data?.adimlar.map((a) => a.ad)).toEqual(['Açılan', 'Yanıtlanan', 'Çözülen', 'Kapanan']);
    const sayilar = data?.adimlar.map((a) => a.ulasan_sayisi) ?? [];
    // Huni daralır: her adım bir öncekinden büyük olamaz.
    expect([...sayilar].sort((x, y) => y - x)).toEqual(sayilar);
    expect(data?.adimlar[0]?.gecis_orani).toBeNull();
    expect(data?.cumle).toBe(`${sayilar[0]} talebin ${sayilar[2]} tanesi çözüldü.`);
    ornekRolSec('ortak');
    const ortak = (await api.GET('/crm/destek/huni')).data;
    expect(ortak?.adimlar[0]?.ulasan_sayisi).toBeLessThan(sayilar[0] ?? 0);
  });

  it('talepleri konuya ve önceliğe göre sayar', async () => {
    const { data } = await api.GET('/crm/sayim', { params: { query: { liste: 'talep' } } });
    expect([data?.satir_basligi, data?.sutun_basligi]).toEqual(['Konu', 'Öncelik']);
    expect(data?.satirlar.map((s) => s.ad)).toEqual(['Satış öncesi soru', 'Satış sonrası destek']);
    expect(data?.sutunlar.map((s) => s.ad)).toEqual(['Düşük', 'Orta', 'Yüksek', 'Acil']);
    const huni = (await api.GET('/crm/destek/huni')).data;
    expect(data?.toplam).toBe(huni?.adimlar[0]?.ulasan_sayisi);
  });

  it('talep çizelgesi açılıştan son güne kadar süreyi verir', async () => {
    const hafta = await cizelge('talep');
    expect(hafta?.cumle).toMatch(/^Bu hafta \d+ açık talebin süresi işliyor\.$/);
    const ilk = hafta?.satirlar.find((s) => s.anahtar === 'TLP-0001');
    expect(ilk).toMatchObject({ kayit_turu: 'talep', kayit_kodu: 'TLP-0001' });
    expect(ilk?.cumle).toMatch(
      /^Talep 18 Kasım 2026 Çarşamba günü açıldı\. Çözüm için son gün \d+ Kasım 2026 \S+\.$/,
    );
    const isaretler = (ilk?.hucreler ?? []).map((h) => h.isaret);
    // Açılıştan önceki günler boştur. Süre açılış günü başlar.
    expect(isaretler.slice(0, 2)).toEqual(['bos', 'bos']);
    expect(['gun', 'baslangic']).toContain(isaretler[2]);
    // Çözülen ve kapanan talep çizelgede yoktur.
    const kodlar = new Set(hafta?.satirlar.map((s) => s.anahtar));
    const talepler = (await api.GET('/crm/destek/talepler')).data?.talepler ?? [];
    for (const t of talepler.filter((x) => x.durum === 'cozuldu' || x.durum === 'kapali')) {
      expect(kodlar.has(t.kod)).toBe(false);
    }
  });
});

describe('CRM örnek API: kurum ve kişi görünümleri', () => {
  it('kurum takvimi kurumun fırsatlarından ve görevlerinden kurulur', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/takvim', {
      params: { query: { ay: '2026-11', kayit_turu: 'kurum', kapsam: 'bagli' } },
    });
    const olaylar = data?.gunler.flatMap((g) => g.olaylar.map((o) => ({ ...o, tarih: g.tarih })));
    const akin = olaylar?.filter((o) => o.ilgili_adi === 'Akın Mobilya') ?? [];
    expect(akin.map((o) => [o.tarih, o.tur, o.kayit_kodu])).toEqual([
      ['2026-11-17', 'gorev', 'FRS-0001'],
      ['2026-11-30', 'kapanis', 'FRS-0001'],
    ]);
    // Her olay bir kuruma aittir.
    expect(olaylar?.every((o) => typeof o.ilgili_adi === 'string')).toBe(true);
    // Aday görevleri kurum takviminde yoktur.
    expect(olaylar?.some((o) => o.kayit_turu === 'aday')).toBe(false);
  });

  it('kişi takvimi kişinin görevlerinden kurulur', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/takvim', {
      params: { query: { ay: '2026-11', kayit_turu: 'kisi', kapsam: 'bagli' } },
    });
    const olaylar = data?.gunler.flatMap((g) => g.olaylar) ?? [];
    expect(olaylar.every((o) => o.tur === 'gorev')).toBe(true);
    expect(olaylar.find((o) => o.kayit_kodu === 'FRS-0001')?.ilgili_adi).toBe('Selin Akın');
    expect(olaylar.find((o) => o.kayit_kodu === 'FRS-0003')?.ilgili_adi).toBe('Elif Yıldız');
    const gecersiz = await hataAl(
      api.GET('/crm/takvim', { params: { query: { ay: '2026-11', kapsam: 'hepsi' as 'bagli' } } }),
    );
    expect([gecersiz.durum, gecersiz.kod]).toEqual([400, 'sorgu-gecersiz']);
  });

  it('kurum çizelgesi günlük iş sayısını verir', async () => {
    ornekRolSec('ortak');
    const hafta = await cizelge('kurum');
    const akin = hafta?.satirlar.find((s) => s.ad === 'Akın Mobilya');
    expect(akin).toMatchObject({
      kayit_turu: 'kurum',
      kayit_kodu: 'KRM-0001',
      cumle: 'Bu hafta bu kurumla 1 iş var.',
    });
    expect(dolu(akin ?? { hucreler: [] })).toEqual([['17', 'is', '1 iş']]);
    expect(hafta?.cumle).toBe(`Bu hafta ${hafta?.satirlar.length} kurumla iş var.`);
    // Başka ortağın kurumu görünmez.
    expect(hafta?.satirlar.some((s) => s.ad === 'Ege Ambalaj')).toBe(false);
  });

  it('kişi çizelgesi kişiyle yapılan günlük görüşme sayısını verir', async () => {
    ornekRolSec('ortak');
    const hafta = await cizelge('kisi');
    expect(hafta?.liste).toBe('kisi');
    expect(hafta?.hafta_baslangici).toBe('2026-11-16');
    expect(hafta?.satirlar.map((s) => [s.ad, s.kayit_turu, s.kayit_kodu, s.cumle])).toEqual([
      ['Elif Yıldız', 'kisi', 'KSI-0003', 'Bu hafta bu kişiyle 1 görüşme yapıldı.'],
      ['Selin Akın', 'kisi', 'KSI-0001', 'Bu hafta bu kişiyle 3 görüşme yapıldı.'],
    ]);
    expect(dolu(hafta?.satirlar[1] ?? { hucreler: [] })).toEqual([
      ['16', 'gorusme', '2 görüşme'],
      ['18', 'gorusme', '1 görüşme'],
    ]);
    expect(hafta?.satirlar[1]?.hucreler).toHaveLength(7);
    expect(hafta?.cumle).toBe('Bu hafta 2 kişiyle görüşme yapıldı.');
    // Başka ortağın kişisi görünmez. Yönetim ekibi projenin bütün kişilerini görür.
    ornekRolSec('sahip');
    expect((await cizelge('kisi'))?.satirlar.map((s) => s.ad)).toEqual([
      'Elif Yıldız',
      'Onur Ege',
      'Selin Akın',
    ]);
  });

  it('kişi çizelgesi kişinin fırsatına yazılan görüşmeyi de sayar, notu saymaz', async () => {
    ornekRolSec('ortak');
    // FRS-0003 fırsatının kişisi Elif Yıldız. Toplantı 15 Kasım 2026 Pazar günü yazıldı.
    const onceki = await cizelge('kisi', '2026-11-09');
    expect(onceki?.satirlar.map((s) => [s.ad, dolu(s)])).toEqual([
      ['Elif Yıldız', [['15', 'gorusme', '1 görüşme']]],
    ]);
    expect(onceki?.cumle).toBe('Bu hafta 1 kişiyle görüşme yapıldı.');
    // FRS-0001 fırsatının kişisi Selin Akın. Yeni görüşme bugüne yazılır.
    await api.POST('/crm/hareketler', {
      body: {
        kayit_turu: 'firsat',
        kayit_kodu: 'FRS-0001',
        alanlar: { tur: 'arama', ozet: 'Teklifi sordum.' },
      },
    });
    await api.POST('/crm/notlar', {
      body: { kayit_turu: 'kisi', kayit_kodu: 'KSI-0001', metin: 'Not görüşme değildir.' },
    });
    const selin = (await cizelge('kisi'))?.satirlar.find((s) => s.kayit_kodu === 'KSI-0001');
    expect(dolu(selin ?? { hucreler: [] })).toEqual([
      ['16', 'gorusme', '2 görüşme'],
      ['18', 'gorusme', '2 görüşme'],
    ]);
    expect(selin?.cumle).toBe('Bu hafta bu kişiyle 4 görüşme yapıldı.');
    const bos = await cizelge('kisi', '2026-11-23');
    expect(bos?.satirlar).toEqual([]);
    expect(bos?.cumle).toBe('Bu hafta kişilerle görüşme yapılmadı.');
  });

  it('aday zaman çizelgesi yalnız adaylara harcanan süreyi verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/zaman-cizelgesi', {
      params: { query: { kayit_turu: 'aday' } },
    });
    expect(data?.satirlar.map((s) => [s.kayit_kodu, s.toplam_dakika])).toEqual([
      ['ADY-0002', 20],
      ['ADY-0004', 15],
    ]);
    expect(data?.toplam_dakika).toBe(35);
    const firsat = (
      await api.GET('/crm/zaman-cizelgesi', { params: { query: { kayit_turu: 'firsat' } } })
    ).data;
    expect(firsat?.satirlar.every((s) => s.kayit_turu === 'firsat')).toBe(true);
  });
});
