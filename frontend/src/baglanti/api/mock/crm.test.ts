// @vitest-environment node
/**
 * Kabul cümlesi: Ortak yalnız kendi adaylarını, fırsatlarını, kişilerini, kurumlarını ve
 * görevlerini görür. Sayıları ve toplamları sunucu verir. Eski sürümle yazma reddedilir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { crmSifirla } from './crm';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';

const api = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function hataDurumu(istek: Promise<unknown>): Promise<number | undefined> {
  try {
    await istek;
    return undefined;
  } catch (hata) {
    return hata instanceof ApiHatasi ? hata.durum : -1;
  }
}

describe('CRM örnek API: adaylar', () => {
  it('ortak yalnız kendi adaylarını ve sayılarını alır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/adaylar');
    const adaylar = data?.adaylar ?? [];
    expect(adaylar).toHaveLength(7);
    expect(adaylar.every((a) => a.sahip_kodu === 'istoc-cozum-05')).toBe(true);
    expect(data?.ozet).toEqual({ toplam: 6, bugun_is: 2, gecikmis_is: 1 });
  });

  it('personel projenin bütün adaylarını alır', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/adaylar');
    expect(data?.adaylar).toHaveLength(12);
  });

  it('durum süzgecini uygular ve tanımadığı durumu reddeder', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/adaylar', { params: { query: { durum: 'yeni' } } });
    expect(data?.adaylar.map((a) => a.kod).sort()).toEqual(['ADY-0001', 'ADY-0005']);
    const yanit = await fetch('http://localhost/api/v1/crm/adaylar?durum=olmayan');
    expect(yanit.status).toBe(400);
  });

  it('sıradaki işi en yakın açık görevden kurar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/adaylar');
    const geciken = data?.adaylar.find((a) => a.kod === 'ADY-0002');
    expect(geciken?.siradaki_is).toBe('Fiyat listesini gönderin.');
    expect(geciken?.siradaki_is_tarihi).toBe('2026-11-16');
    expect(geciken?.siradaki_is_zamani).toBe('gecikti');
    expect(geciken?.siradaki_is_gecikme_gunu).toBe(2);
    const issiz = data?.adaylar.find((a) => a.kod === 'ADY-0007');
    expect(issiz?.siradaki_is).toBeNull();
    expect(issiz?.siradaki_is_zamani).toBeNull();
    // Geciken iş önce, işi olmayan aday sonda gelir.
    expect(data?.adaylar[0]?.kod).toBe('ADY-0002');
  });

  it('başka ortağın adayını 404 ile gizler', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0008' } } })),
    ).toBe(404);
  });

  it('adayın görevlerini, notlarını, geçmişini ve önerilerini verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/adaylar/{kod}', {
      params: { path: { kod: 'ADY-0002' } },
    });
    expect(data?.gorevler.map((g) => g.kod)).toEqual(['GRV-0002', 'GRV-0006']);
    expect(data?.notlar.map((n) => n.kod)).toEqual(['NOT-0001', 'NOT-0002']);
    expect(data?.notlar.every((n) => n.siz)).toBe(true);
    expect(data?.hareketler.length).toBeGreaterThan(0);
    expect(data?.oneriler[0]).toEqual({
      kimlik: 'geciken-gorev',
      metin: 'Geciken görevi bugün tamamlayın.',
      neden: 'Bu kayıtta 1 görev gecikti.',
    });
  });

  it('durumu değiştirir, sürümü artırır ve geçmişe yazar', async () => {
    ornekRolSec('ortak');
    const yol = { params: { path: { kod: 'ADY-0001' } } };
    const once = (await api.GET('/crm/adaylar/{kod}', yol)).data;
    const { data } = await api.PATCH('/crm/adaylar/{kod}', {
      ...yol,
      body: { durum: 'gorusuluyor', surum: once?.aday.surum ?? '' },
    });
    expect(data?.aday.durum).toBe('gorusuluyor');
    expect(data?.aday.surum).not.toBe(once?.aday.surum);
    expect(data?.hareketler[0]?.cumle).toBe('Durumu “Görüşülüyor” yaptınız.');
  });

  it('eski sürümle gelen değişikliği 409 ile reddeder ve kaydı değiştirmez', async () => {
    ornekRolSec('ortak');
    const yol = { params: { path: { kod: 'ADY-0001' } } };
    expect(
      await hataDurumu(
        api.PATCH('/crm/adaylar/{kod}', { ...yol, body: { durum: 'kayip', surum: 'eski' } }),
      ),
    ).toBe(409);
    const { data } = await api.GET('/crm/adaylar/{kod}', yol);
    expect(data?.aday.durum).toBe('yeni');
  });
});

describe('CRM örnek API: fırsatlar', () => {
  it('aşama toplamlarını ve özeti sunucu hesaplar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/firsatlar');
    expect(data?.firsatlar).toHaveLength(6);
    expect(data?.asamalar.map((a) => [a.kod, a.firsat_sayisi, a.toplam_tutar])).toEqual([
      ['gorusme', 2, 106000],
      ['teklif', 1, 96000],
      ['pazarlik', 1, 128500],
      ['kazanildi', 1, 18750.5],
      ['kaybedildi', 1, 31000],
    ]);
    expect(data?.ozet).toEqual({
      acik_sayisi: 4,
      acik_tutar: 330500,
      kazanilan_sayisi: 1,
      kazanilan_tutar: 18750.5,
    });
  });

  it('fırsatı başka aşamaya taşır ve toplamlar değişir', async () => {
    ornekRolSec('ortak');
    const yol = { params: { path: { kod: 'FRS-0002' } } };
    const once = (await api.GET('/crm/firsatlar/{kod}', yol)).data;
    const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
      ...yol,
      body: { asama: 'teklif', surum: once?.firsat.surum ?? '' },
    });
    expect(data?.firsat.asama).toBe('teklif');
    expect(data?.firsat.asama_adi).toBe('Teklif');
    expect(data?.hareketler[0]?.cumle).toBe('Fırsatı “Teklif” aşamasına taşıdınız.');
    const pano = (await api.GET('/crm/firsatlar')).data;
    expect(pano?.asamalar.find((a) => a.kod === 'teklif')?.toplam_tutar).toBe(138000);
    expect(pano?.asamalar.find((a) => a.kod === 'gorusme')?.toplam_tutar).toBe(64000);
  });

  it('eski sürümle taşımayı 409 ile reddeder', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(
        api.PATCH('/crm/firsatlar/{kod}', {
          params: { path: { kod: 'FRS-0002' } },
          body: { asama: 'teklif', surum: 'eski' },
        }),
      ),
    ).toBe(409);
  });
});

describe('CRM örnek API: kişiler ve kurumlar', () => {
  it('kişileri ada göre sıralar ve açık fırsat sayısını verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/kisiler');
    const adlar = data?.kisiler.map((k) => k.ad) ?? [];
    expect(adlar).toHaveLength(6);
    expect(adlar).toEqual([...adlar].sort((a, b) => a.localeCompare(b, 'tr')));
    expect(data?.kisiler.find((k) => k.kod === 'KSI-0004')?.acik_firsat_sayisi).toBe(1);
  });

  it('kurumun kişilerini, fırsatlarını ve açık tutarını verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/kurumlar/{kod}', {
      params: { path: { kod: 'KRM-0001' } },
    });
    expect(data?.kurum.kisi_sayisi).toBe(2);
    expect(data?.kurum.acik_firsat_sayisi).toBe(1);
    expect(data?.kurum.acik_firsat_tutari).toBe(96000);
    expect(data?.kisiler.map((k) => k.kod).sort()).toEqual(['KSI-0001', 'KSI-0005']);
    expect(data?.firsatlar.map((f) => f.kod).sort()).toEqual(['FRS-0001', 'FRS-0005']);
  });

  it('başka ortağın kurumunu ve kişisini 404 ile gizler', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(api.GET('/crm/kurumlar/{kod}', { params: { path: { kod: 'KRM-0005' } } })),
    ).toBe(404);
    expect(
      await hataDurumu(api.GET('/crm/kisiler/{kod}', { params: { path: { kod: 'KSI-0006' } } })),
    ).toBe(404);
  });
});

describe('CRM örnek API: görevler ve notlar', () => {
  it('görevleri güne göre sıralar ve sayar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/gorevler', { params: { query: { durum: 'acik' } } });
    expect(data?.ozet).toEqual({ gecikti: 2, bugun: 3, sonra: 4 });
    const gunler = data?.gorevler.map((g) => g.bitis_tarihi) ?? [];
    expect(gunler).toEqual([...gunler].sort());
    expect(data?.gorevler[0]?.zaman).toBe('gecikti');
  });

  it('görev tamamlanınca adayın sıradaki işi değişir', async () => {
    ornekRolSec('ortak');
    const gorevler = (await api.GET('/crm/gorevler')).data?.gorevler ?? [];
    const gorev = gorevler.find((g) => g.kod === 'GRV-0002');
    const { data } = await api.PATCH('/crm/gorevler/{kod}', {
      params: { path: { kod: 'GRV-0002' } },
      body: { durum: 'tamamlandi', surum: gorev?.surum ?? '' },
    });
    expect(data?.durum).toBe('tamamlandi');
    const aday = (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0002' } } }))
      .data;
    expect(aday?.aday.siradaki_is).toBeNull();
    const ozet = (await api.GET('/crm/gorevler')).data?.ozet;
    expect(ozet?.gecikti).toBe(1);
  });

  it('notu kayda ekler ve yazanı gösterir', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/notlar', {
      body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0001', metin: '  Yarın sabah aranacak.  ' },
    });
    expect(response.status).toBe(201);
    expect(data?.metin).toBe('Yarın sabah aranacak.');
    expect(data?.siz).toBe(true);
    const aday = (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0001' } } }))
      .data;
    expect(aday?.notlar.at(-1)?.kod).toBe(data?.kod);
  });

  it('boş notu ve görülemeyen kaydın notunu reddeder', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(
        api.POST('/crm/notlar', {
          body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0001', metin: '   ' },
        }),
      ),
    ).toBe(400);
    expect(
      await hataDurumu(
        api.POST('/crm/notlar', {
          body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0008', metin: 'Deneme notu.' },
        }),
      ),
    ).toBe(404);
  });

  it('oturum yoksa 401 döner', async () => {
    const { oturumuKapat } = await import('./oturumDurumu');
    oturumuKapat();
    expect(await hataDurumu(api.GET('/crm/gorevler'))).toBe(401);
  });
});

describe('CRM örnek API: görünüm verileri', () => {
  it('huni her aşamaya ulaşan fırsatı ve geçiş oranını verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/huni');
    expect(
      data?.adimlar.map((a) => [a.kod, a.ulasan_sayisi, a.ulasan_tutar, a.gecis_orani]),
    ).toEqual([
      ['gorusme', 6, 380250.5, null],
      ['teklif', 3, 243250.5, 0.5],
      ['pazarlik', 2, 147250.5, 0.6667],
      ['kazanildi', 1, 18750.5, 0.5],
    ]);
    expect(data?.kaybedilen_sayisi).toBe(1);
    expect(data?.kazanma_orani).toBe(0.1667);
  });

  it('pivot kuruma göre satır, sütun ve genel toplamı verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/pivot');
    expect(data?.satir_boyutu).toBe('kurum');
    expect(data?.sutunlar.map((s) => s.kod)).toEqual([
      'gorusme',
      'teklif',
      'pazarlik',
      'kazanildi',
      'kaybedildi',
    ]);
    expect(data?.satirlar.map((s) => [s.ad, s.firsat_sayisi, s.toplam_tutar])).toEqual([
      ['Akın Mobilya', 2, 127000],
      ['Demirtaş Lojistik', 1, 42000],
      ['Poyraz Gıda', 2, 82750.5],
      ['Yıldız Tekstil', 1, 128500],
    ]);
    const akin = data?.satirlar[0];
    expect(akin?.hucreler).toHaveLength(5);
    expect(akin?.hucreler.find((h) => h.sutun === 'teklif')).toEqual({
      sutun: 'teklif',
      firsat_sayisi: 1,
      toplam_tutar: 96000,
    });
    expect(akin?.hucreler.find((h) => h.sutun === 'gorusme')?.firsat_sayisi).toBe(0);
    expect(data?.sutun_toplamlari.map((h) => h.toplam_tutar)).toEqual([
      106000, 96000, 128500, 18750.5, 31000,
    ]);
    expect(data?.firsat_sayisi).toBe(6);
    expect(data?.toplam_tutar).toBe(380250.5);
  });

  it('pivot beklenen kapanış ayına göre de toplar ve tanımadığı boyutu reddeder', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/pivot', { params: { query: { satir: 'ay' } } });
    expect(data?.satirlar.map((s) => [s.kod, s.ad, s.firsat_sayisi, s.toplam_tutar])).toEqual([
      ['2026-11', 'Kasım 2026', 4, 274250.5],
      ['2026-12', 'Aralık 2026', 2, 106000],
    ]);
    const yanit = await fetch('http://localhost/api/v1/crm/pivot?satir=olmayan');
    expect(yanit.status).toBe(400);
    ornekRolSec('sahip');
    const proje = (await api.GET('/crm/pivot', { params: { query: { satir: 'ay' } } })).data;
    expect(proje?.satirlar.at(-1)?.kod).toBe('belirsiz');
  });

  it('takvim ayın her gününü, bugünü ve olayları verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/takvim', { params: { query: { ay: '2026-11' } } });
    expect(data?.gunler).toHaveLength(30);
    expect(data?.gunler[0]).toMatchObject({ tarih: '2026-11-01', hafta_gunu: 7, bugun: false });
    const bugun = data?.gunler.find((g) => g.bugun);
    expect(bugun?.tarih).toBe('2026-11-18');
    expect(bugun?.hafta_gunu).toBe(3);
    expect(bugun?.olaylar.map((o) => o.kimlik)).toEqual(['GRV-0001', 'GRV-0004', 'GRV-0008']);
    const kapanis = data?.gunler.find((g) => g.tarih === '2026-11-25')?.olaylar[0];
    expect(kapanis).toMatchObject({
      tur: 'kapanis',
      kayit_turu: 'firsat',
      kayit_kodu: 'FRS-0003',
      baslik: 'Fırsatın beklenen kapanış günü.',
    });
    expect(data?.olay_sayisi).toBe(11);
    expect(data?.onceki_ay).toBe('2026-10');
    expect(data?.sonraki_ay).toBe('2026-12');
  });

  it('takvim ayı vermeyince bu ayı kullanır ve yanlış ayı reddeder', async () => {
    ornekRolSec('ortak');
    expect((await api.GET('/crm/takvim')).data?.ay).toBe('2026-11');
    const yanit = await fetch('http://localhost/api/v1/crm/takvim?ay=2026-13');
    expect(yanit.status).toBe(400);
  });

  it('zaman çizelgesi haftanın günlerini, satırlarını ve toplamlarını verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/zaman-cizelgesi');
    expect(data?.hafta_baslangici).toBe('2026-11-16');
    expect(data?.onceki_hafta).toBe('2026-11-09');
    expect(data?.sonraki_hafta).toBe('2026-11-23');
    expect(data?.gunler.map((g) => [g.hafta_gunu, g.toplam_dakika])).toEqual([
      [1, 125],
      [2, 120],
      [3, 60],
      [4, 0],
      [5, 0],
      [6, 0],
      [7, 0],
    ]);
    expect(data?.gunler[2]?.bugun).toBe(true);
    expect(data?.satirlar.map((s) => [s.kayit_kodu, s.toplam_dakika])).toEqual([
      ['FRS-0003', 195],
      ['FRS-0001', 75],
      ['ADY-0002', 20],
      ['ADY-0004', 15],
    ]);
    expect(data?.satirlar[0]?.hucreler.map((h) => h.dakika)).toEqual([60, 90, 45, 0, 0, 0, 0]);
    expect(data?.toplam_dakika).toBe(305);
  });

  it('zaman çizelgesi başka haftayı verir ve Pazartesi olmayan günü reddeder', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/zaman-cizelgesi', {
      params: { query: { hafta: '2026-11-09' } },
    });
    expect(data?.toplam_dakika).toBe(180);
    const yanit = await fetch('http://localhost/api/v1/crm/zaman-cizelgesi?hafta=2026-11-17');
    expect(yanit.status).toBe(400);
  });
});

const adayYolu = (kod: string) => ({ params: { path: { kod } } });

describe('CRM örnek API: fırsatın temel soruları', () => {
  it('açık fırsat ihtiyacı, sorumluyu, olasılığı ve son görüşmeyi verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0003'));
    const f = data?.firsat;
    expect(f?.ihtiyac).toBe('Mağaza ve depo için tek sistem istiyor.');
    expect(f?.sahip_adi.length).toBeGreaterThan(0);
    expect(f?.olasilik).toBe(0.8);
    expect(f?.beklenen_tutar).toBe(102800);
    expect(f?.son_gorusme).toBe('Toplantı yaptınız.');
    expect(f?.son_gorusme_tarihi).toBe('2026-11-15');
    expect(f?.eksikler).toEqual([]);
    expect(data?.kayip_nedenleri.map((n) => n.kod)).toContain('fiyat');
  });

  it('eksik temel bilgiyi sunucu söyler', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0002'));
    expect(data?.firsat.eksikler).toEqual(['ihtiyac', 'son-gorusme']);
    const kapali = (await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0005'))).data;
    expect(kapali?.firsat.eksikler).toEqual([]);
    expect(kapali?.firsat.kayip_nedeni).toBe('fiyat');
    expect(kapali?.firsat.kayip_nedeni_adi).toBe('Fiyat yüksek geldi');
  });

  it('kayıp nedeni olmadan fırsatı kaybedildi yapmaz', async () => {
    ornekRolSec('ortak');
    const once = (await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0002'))).data;
    const surum = once?.firsat.surum ?? '';
    expect(
      await hataDurumu(
        api.PATCH('/crm/firsatlar/{kod}', {
          ...adayYolu('FRS-0002'),
          body: { asama: 'kaybedildi', surum },
        }),
      ),
    ).toBe(400);
    const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
      ...adayYolu('FRS-0002'),
      body: { asama: 'kaybedildi', kayip_nedeni: 'rakip', surum },
    });
    expect(data?.firsat.asama).toBe('kaybedildi');
    expect(data?.firsat.kayip_nedeni_adi).toBe('Rakibi seçti');
    expect(data?.firsat.olasilik).toBe(0);
  });

  it('fırsatın tutarını, kapanış gününü ve ihtiyacını şemayla doğrulayıp değiştirir', async () => {
    ornekRolSec('ortak');
    const once = (await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0002'))).data;
    const surum = once?.firsat.surum ?? '';
    expect(
      await hataDurumu(
        api.PATCH('/crm/firsatlar/{kod}', {
          ...adayYolu('FRS-0002'),
          body: { surum, alanlar: { tutar: -5 } },
        }),
      ),
    ).toBe(400);
    const { data } = await api.PATCH('/crm/firsatlar/{kod}', {
      ...adayYolu('FRS-0002'),
      body: {
        surum,
        alanlar: { tutar: 50000, beklenen_kapanis: '2026-12-01', ihtiyac: 'Depo takibi istiyor.' },
      },
    });
    expect(data?.firsat.tutar).toBe(50000);
    expect(data?.firsat.beklenen_tutar).toBe(10000);
    expect(data?.firsat.ihtiyac).toBe('Depo takibi istiyor.');
    expect(data?.firsat.eksikler).toEqual(['son-gorusme']);
  });

  it('yeni fırsatı ilk aşamada açar ve göremediği kurumu reddeder', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/firsatlar', {
      body: { alanlar: { ad: 'Akın Mobilya yeni şube', kurum_kodu: 'KRM-0001', tutar: 20000 } },
    });
    expect(response.status).toBe(201);
    expect(data?.firsat.asama).toBe('gorusme');
    expect(data?.firsat.kurum_adi).toBe('Akın Mobilya');
    expect(
      await hataDurumu(
        api.POST('/crm/firsatlar', {
          body: { alanlar: { ad: 'Deneme', kurum_kodu: 'KRM-0005', tutar: 1 } },
        }),
      ),
    ).toBe(400);
  });
});

describe('CRM örnek API: görüşme, görev ve şema', () => {
  it('form şemasını şirketin kendi alanlarıyla verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'aday' } } });
    const sema = data?.sema as { required?: string[]; properties?: Record<string, unknown> };
    expect(sema.required).toEqual(['ad', 'kaynak']);
    expect(Object.keys(sema.properties ?? {})).toEqual(
      expect.arrayContaining(['ad', 'eposta', 'ihtiyac', 'calisan_sayisi', 'ilgilendigi_paket']),
    );
  });

  it('görüşme kaydı geçmişe yazılır ve adayın son görüşme günü değişir', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/hareketler', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0001',
        alanlar: { tur: 'arama', ozet: 'Fiyat sordu. Cuma günü yeniden arayacağım.' },
      },
    });
    expect(response.status).toBe(201);
    expect(data?.cumle).toBe('Telefonla görüştünüz.');
    expect(data?.ozet).toBe('Fiyat sordu. Cuma günü yeniden arayacağım.');
    const aday = (await api.GET('/crm/adaylar/{kod}', adayYolu('ADY-0001'))).data;
    expect(aday?.aday.son_temas_tarihi).toBe('2026-11-18');
    expect(aday?.hareketler[0]?.tur).toBe('arama');
    expect(
      await hataDurumu(
        api.POST('/crm/hareketler', {
          body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0001', alanlar: { tur: 'arama', ozet: '' } },
        }),
      ),
    ).toBe(400);
  });

  it('görev eklenir ve adayın sıradaki işi olur', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/gorevler', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0007',
        alanlar: { baslik: 'Kataloğu gönderin.', bitis_tarihi: '2026-11-19', hatirlatma: true },
      },
    });
    expect(response.status).toBe(201);
    expect(data?.hatirlatma).toBe(true);
    expect(data?.zaman).toBe('sonra');
    const aday = (await api.GET('/crm/adaylar/{kod}', adayYolu('ADY-0007'))).data;
    expect(aday?.aday.siradaki_is).toBe('Kataloğu gönderin.');
  });

  it('kişi ve kurum sayfası bağlı kayıtların geçmişini tek akışta verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/kurumlar/{kod}', adayYolu('KRM-0001'));
    const kayitlar = new Set(data?.hareketler.map((h) => h.kayit_kodu));
    expect(kayitlar.has('FRS-0001')).toBe(true);
    expect(kayitlar.has('KSI-0001')).toBe(true);
    expect(kayitlar.has('KRM-0001')).toBe(true);
    const gunler = data?.hareketler.map((h) => h.tarih) ?? [];
    expect(gunler).toEqual([...gunler].sort().reverse());
    expect(data?.hareketler.some((h) => h.tur === 'not' && h.ozet !== null)).toBe(true);
  });
});

describe('CRM örnek API: aday ekleme, atama ve dönüştürme', () => {
  const yeni = {
    ad: 'Deniz Aktaş',
    kurum_adi: 'Aktaş Züccaciye',
    eposta: 'deniz@aktas.test',
    kaynak: 'fuar',
    calisan_sayisi: 8,
  };

  it('yeni adayı şemayla doğrular, ekler ve özel alanını etiketiyle verir', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(api.POST('/crm/adaylar', { body: { alanlar: { ad: 'Eksik Kayıt' } } })),
    ).toBe(400);
    const { data, response } = await api.POST('/crm/adaylar', { body: { alanlar: yeni } });
    expect(response.status).toBe(201);
    expect(data?.aday.durum).toBe('yeni');
    expect(data?.aday.sahip_kodu).toBe('istoc-cozum-05');
    expect(data?.aday.ozel_alanlar).toEqual([
      { anahtar: 'calisan_sayisi', etiket: 'Çalışan sayısı', deger: '8' },
    ]);
    expect((await api.GET('/crm/adaylar')).data?.adaylar).toHaveLength(8);
  });

  it('benzer kaydı yakalar ve onaysız eklemeyi 409 ile reddeder', async () => {
    ornekRolSec('ortak');
    const benzer = { ...yeni, eposta: 'aday02@ornek.test' };
    const denetim = (await api.POST('/crm/mukerrer-denetimi', { body: { alanlar: benzer } })).data;
    expect(denetim?.eslesmeler.map((e) => e.kayit_kodu)).toEqual(['ADY-0002']);
    expect(await hataDurumu(api.POST('/crm/adaylar', { body: { alanlar: benzer } }))).toBe(409);
    const { response } = await api.POST('/crm/adaylar', {
      body: { alanlar: benzer, mukerrer_onayi: true },
    });
    expect(response.status).toBe(201);
  });

  it('sorumluyu yalnız yönetim ekibi değiştirir', async () => {
    ornekRolSec('ortak');
    expect(await hataDurumu(api.GET('/crm/sorumlular'))).toBe(403);
    const aday = (await api.GET('/crm/adaylar/{kod}', adayYolu('ADY-0001'))).data;
    expect(
      await hataDurumu(
        api.PATCH('/crm/adaylar/{kod}', {
          ...adayYolu('ADY-0001'),
          body: { sahip_kodu: 'istoc-cozum-03', surum: aday?.aday.surum ?? '' },
        }),
      ),
    ).toBe(403);
    ornekRolSec('sahip');
    const sorumlular = (await api.GET('/crm/sorumlular')).data?.sorumlular ?? [];
    expect(sorumlular.map((s) => s.kod)).toContain('istoc-cozum-03');
    const { data } = await api.PATCH('/crm/adaylar/{kod}', {
      ...adayYolu('ADY-0001'),
      body: { sahip_kodu: 'istoc-cozum-03', surum: aday?.aday.surum ?? '' },
    });
    expect(data?.aday.sahip_kodu).toBe('istoc-cozum-03');
    expect(data?.hareketler[0]?.tur).toBe('atama');
  });

  it('adayı fırsata dönüştürür: kişi, kurum ve fırsat kurulur', async () => {
    ornekRolSec('ortak');
    const aday = (await api.GET('/crm/adaylar/{kod}', adayYolu('ADY-0003'))).data;
    const { data, response } = await api.POST('/crm/adaylar/{kod}/donustur', {
      ...adayYolu('ADY-0003'),
      body: {
        surum: aday?.aday.surum ?? '',
        alanlar: { firsat_adi: 'Şahin Ev Tekstili mağaza paketi', tutar: 75000 },
      },
    });
    expect(response.status).toBe(201);
    const firsat = (await api.GET('/crm/firsatlar/{kod}', adayYolu(data?.firsat_kodu ?? ''))).data;
    expect(firsat?.firsat.asama).toBe('gorusme');
    expect(firsat?.firsat.kurum_adi).toBe('Şahin Ev Tekstili');
    expect(firsat?.firsat.kisi_adi).toBe('Fatma Şahin');
    expect(firsat?.firsat.ihtiyac).toBe('İki mağazasını tek yerden yönetmek istiyor.');
    const sonra = (await api.GET('/crm/adaylar/{kod}', adayYolu('ADY-0003'))).data;
    expect(sonra?.aday.durum).toBe('donustu');
    // Dönüşen aday ikinci kez dönüştürülmez.
    expect(
      await hataDurumu(
        api.POST('/crm/adaylar/{kod}/donustur', {
          ...adayYolu('ADY-0003'),
          body: { surum: sonra?.aday.surum ?? '', alanlar: { firsat_adi: 'İkinci', tutar: 1 } },
        }),
      ),
    ).toBe(409);
  });
});

describe('CRM örnek API: mükerrer kayıtlar', () => {
  it('aynı e-postalı kişileri ve aynı adlı kurumları gruplar', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await api.GET('/crm/mukerrerler');
    expect(data?.gruplar.map((g) => [g.kayit_turu, g.kayitlar.map((k) => k.kayit_kodu)])).toEqual([
      ['kisi', ['KSI-0006', 'KSI-0011']],
      ['kurum', ['KRM-0005', 'KRM-0009']],
    ]);
    ornekRolSec('ortak');
    expect((await api.GET('/crm/mukerrerler')).data?.gruplar).toEqual([]);
  });

  it('iki kurumu birleştirir: kişiler ve fırsatlar hedefe taşınır, kaynak silinir', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await api.POST('/crm/birlestir', {
      body: { kayit_turu: 'kurum', kaynak_kodu: 'KRM-0009', hedef_kodu: 'KRM-0005' },
    });
    expect(data).toEqual({ kayit_turu: 'kurum', kayit_kodu: 'KRM-0005' });
    expect(await hataDurumu(api.GET('/crm/kurumlar/{kod}', adayYolu('KRM-0009')))).toBe(404);
    const hedef = (await api.GET('/crm/kurumlar/{kod}', adayYolu('KRM-0005'))).data;
    expect(hedef?.kisiler.map((k) => k.kod).sort()).toEqual(['KSI-0006', 'KSI-0011']);
    const gruplar = (await api.GET('/crm/mukerrerler')).data?.gruplar ?? [];
    expect(gruplar.map((g) => g.kayit_turu)).toEqual(['kisi']);
  });

  it('başka ortağın kaydını birleştirmez', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(
        api.POST('/crm/birlestir', {
          body: { kayit_turu: 'kurum', kaynak_kodu: 'KRM-0009', hedef_kodu: 'KRM-0005' },
        }),
      ),
    ).toBe(404);
  });
});

describe('CRM örnek API: rapor', () => {
  it('hat değerini, tahmini, performansı ve kayıp nedenlerini verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/rapor');
    expect(data?.hat).toEqual({
      acik_sayisi: 4,
      acik_tutar: 330500,
      beklenen_tutar: 172000,
      kazanilan_sayisi: 1,
      kazanilan_tutar: 18750.5,
      kaybedilen_sayisi: 1,
      kazanma_orani: 0.5,
    });
    expect(data?.tahmin).toEqual([
      {
        kod: '2026-11',
        ad: 'Kasım 2026',
        firsat_sayisi: 2,
        toplam_tutar: 224500,
        beklenen_tutar: 150800,
      },
      {
        kod: '2026-12',
        ad: 'Aralık 2026',
        firsat_sayisi: 2,
        toplam_tutar: 106000,
        beklenen_tutar: 21200,
      },
    ]);
    expect(data?.sorumlular).toHaveLength(1);
    expect(data?.sorumlular[0]).toMatchObject({
      kod: 'istoc-cozum-05',
      acik_sayisi: 4,
      kazanilan_sayisi: 1,
      kazanma_orani: 0.5,
    });
    expect(data?.kayip_nedenleri).toEqual([
      { kod: 'fiyat', ad: 'Fiyat yüksek geldi', firsat_sayisi: 1, toplam_tutar: 31000 },
    ]);
  });

  it('yönetim ekibine bütün sorumluları verir', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/rapor');
    expect(data?.sorumlular.map((s) => s.kod).sort()).toEqual([
      'istoc-cozum-01',
      'istoc-cozum-03',
      'istoc-cozum-05',
    ]);
    expect(data?.hat.acik_sayisi).toBe(7);
    expect(data?.tahmin.at(-1)?.kod).toBe('belirsiz');
  });
});

describe('CRM örnek API: teklif', () => {
  const kalemler = [
    { urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 10 },
    { urun_kodu: 'URN-0005', miktar: 1 },
  ];

  it('ürün kataloğunu ve teklif formunun şemasını verir', async () => {
    ornekRolSec('ortak');
    const urunler = (await api.GET('/crm/urunler')).data?.urunler ?? [];
    expect(urunler.map((u) => u.kod)).toContain('URN-0002');
    expect(urunler.find((u) => u.kod === 'URN-0002')).toMatchObject({
      birim_fiyat: 48000,
      kdv_orani: 0.2,
    });
    const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'teklif' } } });
    const sema = data?.sema as { properties?: { kalemler?: { type?: string; minItems?: number } } };
    expect(sema.properties?.kalemler).toMatchObject({ type: 'array', minItems: 1 });
  });

  it('kaydetmeden önce iskonto, KDV ve genel toplamı hesaplar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/teklifler/onizle', {
      body: { firsat_kodu: 'FRS-0001', alanlar: { para_birimi: 'TRY', kalemler } },
    });
    expect(data?.kalemler[0]).toEqual({
      urun_kodu: 'URN-0002',
      urun_adi: 'Mağaza paketi (yıllık)',
      ozellikler: [],
      miktar: 2,
      birim_fiyat: 48000,
      iskonto_orani: 0.1,
      ara_toplam: 96000,
      iskonto_tutari: 9600,
      kdv_orani: 0.2,
      kdv_tutari: 17280,
      toplam: 103680,
    });
    expect(data?.ara_toplam).toBe(103500);
    expect(data?.iskonto_tutari).toBe(9600);
    expect(data?.kdv_tutari).toBe(18780);
    expect(data?.genel_toplam).toBe(112680);
    // Önizleme kayıt açmaz.
    const liste = (await api.GET('/crm/teklifler', { params: { query: { firsat: 'FRS-0001' } } }))
      .data;
    expect(liste?.teklifler).toHaveLength(1);
  });

  it('başka para biriminde birim fiyatı örnek kurla çevirir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/teklifler/onizle', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: { para_birimi: 'USD', kalemler: [{ urun_kodu: 'URN-0001', miktar: 1 }] },
      },
    });
    expect(data?.para_birimi).toBe('USD');
    expect(data?.kalemler[0]?.birim_fiyat).toBe(600);
    expect(data?.genel_toplam).toBe(720);
  });

  it('teklifi taslak olarak kaydeder, geçmişe yazar ve durumunu değiştirir', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: { para_birimi: 'TRY', gecerlilik_tarihi: '2026-12-15', kalemler },
      },
    });
    expect(response.status).toBe(201);
    expect(data?.durum).toBe('taslak');
    expect(data?.kurum_adi).toBe('Akın Mobilya');
    expect(data?.genel_toplam).toBe(112680);
    const firsat = (await api.GET('/crm/firsatlar/{kod}', adayYolu('FRS-0001'))).data;
    expect(firsat?.hareketler[0]).toMatchObject({ tur: 'teklif', cumle: 'Teklif hazırladınız.' });
    const kod = data?.kod ?? '';
    const guncel = await api.PATCH('/crm/teklifler/{kod}', {
      ...adayYolu(kod),
      body: { durum: 'gonderildi', surum: data?.surum ?? '' },
    });
    expect(guncel.data?.durum_adi).toBe('Gönderildi');
    expect(
      await hataDurumu(
        api.PATCH('/crm/teklifler/{kod}', {
          ...adayYolu(kod),
          body: { durum: 'kabul', surum: data?.surum ?? '' },
        }),
      ),
    ).toBe(409);
  });

  it('boş kalemi, tanımadığı ürünü ve görülemeyen fırsatı reddeder', async () => {
    ornekRolSec('ortak');
    const gonder = (firsat: string, alanlar: Record<string, unknown>) =>
      hataDurumu(api.POST('/crm/teklifler', { body: { firsat_kodu: firsat, alanlar } }));
    expect(await gonder('FRS-0001', { para_birimi: 'TRY', kalemler: [] })).toBe(400);
    expect(
      await gonder('FRS-0001', {
        para_birimi: 'TRY',
        kalemler: [{ urun_kodu: 'YOK', miktar: 1 }],
      }),
    ).toBe(400);
    expect(
      await gonder('FRS-0001', {
        para_birimi: 'TRY',
        kalemler: [{ urun_kodu: 'URN-0001', miktar: 1, iskonto_yuzdesi: 150 }],
      }),
    ).toBe(400);
    expect(await gonder('FRS-0007', { para_birimi: 'TRY', kalemler })).toBe(404);
    expect(await hataDurumu(api.GET('/crm/teklifler/{kod}', adayYolu('TKL-0002')))).toBe(404);
  });

  it('yarım kuruşu yukarı yuvarlar ve toplamı kalemlerden toplar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/teklifler/onizle', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: {
          para_birimi: 'EUR',
          kalemler: [{ urun_kodu: 'URN-0004', miktar: 1, iskonto_yuzdesi: 25 }],
        },
      },
    });
    // 3.600 lira 44 kurla 81,82 avro eder. Yüzde 25 iskonto 20,455 avrodur ve 20,46 olur.
    expect(data?.kalemler[0]).toMatchObject({
      birim_fiyat: 81.82,
      iskonto_tutari: 20.46,
      kdv_tutari: 12.27,
      toplam: 73.63,
    });
    expect(data?.genel_toplam).toBe(73.63);
  });

  it('teklifin durum sırasını korur ve sonraki durumları söyler', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/teklifler/{kod}', adayYolu('TKL-0001'));
    expect(data?.durum).toBe('gonderildi');
    expect(data?.sonraki_durumlar).toEqual(['kabul', 'red']);
    const degistir = (durum: string) =>
      hataDurumu(
        api.PATCH('/crm/teklifler/{kod}', {
          ...adayYolu('TKL-0001'),
          body: { durum: durum as 'taslak', surum: data?.surum ?? '' },
        }),
      );
    expect(await degistir('taslak')).toBe(409);
    expect(await degistir('toString')).toBe(400);
    const kabul = await api.PATCH('/crm/teklifler/{kod}', {
      ...adayYolu('TKL-0001'),
      body: { durum: 'kabul', surum: data?.surum ?? '' },
    });
    expect(kabul.data?.sonraki_durumlar).toEqual([]);
  });

  it('kapalı fırsata teklif hazırlatmaz', async () => {
    ornekRolSec('ortak');
    const govde = { firsat_kodu: 'FRS-0004', alanlar: { para_birimi: 'TRY', kalemler } };
    expect(await hataDurumu(api.POST('/crm/teklifler', { body: govde }))).toBe(409);
    expect(await hataDurumu(api.POST('/crm/teklifler/onizle', { body: govde }))).toBe(409);
  });

  it('ortağa başka ortağın teklifini listede, değişiklikte ve hesapta göstermez', async () => {
    ornekRolSec('ortak');
    const liste = await api.GET('/crm/teklifler', {});
    expect(liste.data?.teklifler.map((t) => t.kod)).toEqual(['TKL-0001']);
    expect(
      await hataDurumu(
        api.PATCH('/crm/teklifler/{kod}', {
          ...adayYolu('TKL-0002'),
          body: { durum: 'gonderildi', surum: '1' },
        }),
      ),
    ).toBe(404);
    expect(
      await hataDurumu(
        api.POST('/crm/teklifler/onizle', {
          body: { firsat_kodu: 'FRS-0007', alanlar: { para_birimi: 'TRY', kalemler } },
        }),
      ),
    ).toBe(404);
  });
});

describe('CRM örnek API: satış temsilcisi', () => {
  /** Formdaki satış temsilcisi alanı. Alan yoksa `undefined` döner. */
  async function temsilciAlani() {
    const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'aday' } } });
    const sema = data?.sema as {
      required?: string[];
      properties?: Record<string, { title?: string; enum?: string[]; 'x-arama'?: boolean }>;
    };
    return { alan: sema.properties?.sahip_kodu, zorunlu: sema.required?.includes('sahip_kodu') };
  }
  const alanlar = {
    ad: 'Kartvizit Müşterisi',
    kurum_adi: 'Kartvizit Ltd',
    kaynak: 'fuar',
    eposta: 'kart@ornek.test',
  };

  it('personel aday formunda satış temsilcisini arayarak seçer ve alan zorunludur', async () => {
    const { alan, zorunlu } = await temsilciAlani();
    expect(alan?.title).toBe('Satış temsilcisi');
    expect(alan?.['x-arama']).toBe(true);
    expect(alan?.enum).toContain('istoc-cozum-05');
    expect(zorunlu).toBe(true);
  });

  it('ortak kendi adına kaydeder, formda satış temsilcisi alanı yoktur', async () => {
    ornekRolSec('ortak');
    expect((await temsilciAlani()).alan).toBeUndefined();
    const { data } = await api.POST('/crm/adaylar', { body: { alanlar } });
    expect(data?.aday.sahip_kodu).toBe('istoc-cozum-05');
  });

  it('personelin seçtiği kişi adayın satış temsilcisi olur ve bildirim alır', async () => {
    const { data } = await api.POST('/crm/adaylar', {
      body: { alanlar: { ...alanlar, sahip_kodu: 'istoc-cozum-05' } },
    });
    expect(data?.aday.sahip_kodu).toBe('istoc-cozum-05');
    ornekRolSec('ortak');
    const bildirimler = await api.GET('/crm/bildirimler');
    expect(JSON.stringify(bildirimler.data)).toContain('Kartvizit Müşterisi');
  });

  it('personel satış temsilcisi seçmeden ya da listede olmayan kişiyle kaydedemez', async () => {
    expect(await hataDurumu(api.POST('/crm/adaylar', { body: { alanlar } }))).toBe(400);
    expect(
      await hataDurumu(
        api.POST('/crm/adaylar', { body: { alanlar: { ...alanlar, sahip_kodu: 'yok-01' } } }),
      ),
    ).toBe(400);
  });
});

it('dönüşüm kişinin unvanını kaynak yazımıyla korur', async () => {
  ornekRolSec('ortak');
  const { crmDeposu } = await import('./crm');
  const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0003');
  if (!aday) throw new Error('Örnek aday bulunamadı.');
  aday.unvan = 'Satış, Pazarlama';
  const { data } = await api.POST('/crm/adaylar/{kod}/donustur', {
    ...adayYolu(aday.kod),
    body: { surum: aday.surum, alanlar: { firsat_adi: 'Örnek fırsat', tutar: 1000 } },
  });
  expect(crmDeposu().kisiler.find((k) => k.kod === data?.kisi_kodu)?.unvan).toBe(aday.unvan);
});
