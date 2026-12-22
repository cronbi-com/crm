// @vitest-environment node
/**
 * Kabul cümlesi: Sahip yeni ortak türü ekler. Personel türleri okur, yalnız Sahip yazar.
 * Ortak türleri göremez. Koşullu kural şeması düzenleyici bilgisini taşır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import type { operations } from '../tipler';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { kuralDurumunuSifirla } from './kurallar';

const api = istemciOlustur('http://localhost/api/v1');

type TurIstegi = operations['turEkle']['requestBody']['content']['application/json'];

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function yeniTur(degisiklik: Partial<TurIstegi> = {}): TurIstegi {
  return {
    ad: 'Bayi Ağı Üyesi',
    aciklama: 'Bölgesinde satış yapar ve müşteri tanıştırır.',
    katkilar: ['kapatir', 'tanistir'],
    odeme_bicimi: 'nakit',
    vergi_profili: 'fatura',
    gorunurluk: {
      alt_seviye_sayisi: 1,
      ad_gorunur: true,
      toplam_gorunur: false,
      musteri_adi_gorunur: false,
    },
    alan_semasi: {
      type: 'object',
      properties: { bolge: { type: 'string', title: 'Bölge' } },
    },
    ...degisiklik,
  };
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  kuralDurumunuSifirla();
});
afterAll(() => sunucu.close());

describe('ortak türleri', () => {
  it('Sahip türleri düzenleyebilir, muhasebe yalnız okur, ortak 403 alır', async () => {
    const { data: sahip } = await api.GET('/turler');
    expect(sahip?.duzenleyebilir).toBe(true);
    expect(sahip?.turler.map((t) => t.kod)).toContain('kadrolu-uzman');

    ornekRolSec('muhasebe');
    const { data: muhasebe } = await api.GET('/turler');
    expect(muhasebe?.duzenleyebilir).toBe(false);
    const { data: ayrinti } = await api.GET('/turler/{tur}', {
      params: { path: { tur: 'cozum-ortagi' } },
    });
    expect(ayrinti?.duzenleyebilir).toBe(false);
    const yasak = await hataAl(api.POST('/turler', { body: yeniTur() }));
    expect(yasak.durum).toBe(403);
    expect(yasak.mesaj).toBe('Bu işlemi yalnız işletme sahibi yapabilir.');

    ornekRolSec('ortak');
    expect((await hataAl(api.GET('/turler'))).durum).toBe(403);
    expect((await hataAl(api.POST('/turler', { body: yeniTur() }))).durum).toBe(403);
  });

  it('yeni türü ekler, kısa adı üretir ve ilk taslağı kurar', async () => {
    const { data, response } = await api.POST('/turler', { body: yeniTur() });
    expect(response.status).toBe(201);
    expect(data?.duzenleyebilir).toBe(true);
    expect(data?.tur).toMatchObject({
      kod: 'bayi-agi-uyesi',
      ad: 'Bayi Ağı Üyesi',
      ortak_sayisi: 0,
      gecerli_kural_seti: { surum: 1, durum: 'taslak', yururluk_tarihi: null },
    });
    expect(data?.tur.gorunurluk_politikasi.aciklama).toBe(
      'Ortak kendi bütün kayıtlarını görür. 1 seviye altındaki kişilerin adını görür. Toplam hakedişini ve müşteri adlarını görmez.',
    );
    expect(data?.kural_setleri).toHaveLength(1);

    const { data: liste } = await api.GET('/turler');
    expect(liste?.turler.map((t) => t.kod)).toContain('bayi-agi-uyesi');
    const { data: ayrinti } = await api.GET('/turler/{tur}', {
      params: { path: { tur: 'bayi-agi-uyesi' } },
    });
    expect(ayrinti?.tur.ad).toBe('Bayi Ağı Üyesi');
    const { data: sema } = await api.GET('/sema/ortak-turu/{tur}', {
      params: { path: { tur: 'bayi-agi-uyesi' } },
    });
    expect(sema?.sema).toHaveProperty('properties.bolge');
    const { data: kural } = await api.GET('/turler/{tur}/kurallar/{surum}', {
      params: { path: { tur: 'bayi-agi-uyesi', surum: 1 } },
    });
    expect(kural).toMatchObject({
      durum: 'taslak',
      aciklama: 'Yeni türün ilk taslağı.',
      degisiklikler: ['İlk sürüm.'],
      bloklar: [],
      yayin_engeli: 'Taslağa en az bir blok ekleyin.',
    });
  });

  it('Türkçe harfleri ASCII kısa ada çevirir', async () => {
    const { data } = await api.POST('/turler', {
      body: yeniTur({ ad: '  Çığ Özel Şube İş Ortağı!! ' }),
    });
    expect(data?.tur.kod).toBe('cig-ozel-sube-is-ortagi');
  });

  it('aynı kısa ad varsa 409 döner', async () => {
    const hata = await hataAl(api.POST('/turler', { body: yeniTur({ ad: 'Çözüm Ortağı' }) }));
    expect(hata.durum).toBe(409);
    expect(hata.kod).toBe('tur-var');
  });

  it.each<[string, Partial<TurIstegi>]>([
    ['kısa ad', { ad: 'A' }],
    ['uzun açıklama', { aciklama: 'x'.repeat(301) }],
    ['boş katkı', { katkilar: [] }],
    ['tekrarlı katkı', { katkilar: ['kapatir', 'kapatir'] }],
    ['yanlış ödeme biçimi', { odeme_bicimi: 'havale' as TurIstegi['odeme_bicimi'] }],
    ['olmayan vergi profili', { vergi_profili: 'yok-boyle' }],
    [
      'büyük seviye',
      {
        gorunurluk: {
          alt_seviye_sayisi: 6,
          ad_gorunur: true,
          toplam_gorunur: true,
          musteri_adi_gorunur: true,
        },
      },
    ],
    ['nesne olmayan şema', { alan_semasi: { type: 'string' } }],
  ])('%s için 400 döner', async (_ad, degisiklik) => {
    const hata = await hataAl(api.POST('/turler', { body: yeniTur(degisiklik) }));
    expect(hata.durum).toBe(400);
    expect(hata.mesaj).toMatch(/\.$/);
  });

  it('görünürlük anlatımı tohum cümleleriyle aynıdır', async () => {
    const { data: hepsi } = await api.POST('/turler', {
      body: yeniTur({
        ad: 'Ağ Ortağı',
        gorunurluk: {
          alt_seviye_sayisi: 2,
          ad_gorunur: true,
          toplam_gorunur: true,
          musteri_adi_gorunur: false,
        },
      }),
    });
    expect(hepsi?.tur.gorunurluk_politikasi.aciklama).toBe(
      'Ortak kendi bütün kayıtlarını görür. 2 seviye altındaki kişilerin adını ve toplam hakedişini görür. Müşteri adlarını görmez.',
    );
    const { data: kapali } = await api.POST('/turler', {
      body: yeniTur({
        ad: 'Tek Ortak',
        gorunurluk: {
          alt_seviye_sayisi: 0,
          ad_gorunur: true,
          toplam_gorunur: true,
          musteri_adi_gorunur: true,
        },
      }),
    });
    expect(kapali?.tur.gorunurluk_politikasi.aciklama).toBe(
      'Ortak yalnız kendi kayıtlarını görür.',
    );
  });

  it('koşullu kural şeması düzenleyiciyi ve bütün türleri taşır', async () => {
    await api.POST('/turler', { body: yeniTur() });
    const { data: katalog } = await api.GET('/kural-bloklari');
    const { data: sema } = await api.GET('/sema/kural-blogu/{tur}', {
      params: { path: { tur: 'kosullu-kural' } },
    });
    const { data: kural } = await api.GET('/turler/{tur}/kurallar/{surum}', {
      params: { path: { tur: 'marka-elcisi', surum: 2 } },
    });
    const semalar = [
      katalog?.bloklar.find((b) => b.tur === 'kosullu-kural')?.ayar_semasi,
      sema?.sema,
      kural?.bloklar.find((b) => b.tur === 'kosullu-kural')?.ayar_semasi,
    ];
    for (const s of semalar) {
      expect(s).toHaveProperty(['properties', 'kosul', 'x-duzenleyici'], 'jsonlogic');
      const degiskenler = (s as { properties: { kosul: { 'x-degiskenler': unknown[] } } })
        .properties.kosul['x-degiskenler'];
      expect(degiskenler).toHaveLength(5);
      expect(degiskenler[0]).toMatchObject({
        ad: 'ortak_turu',
        tur: 'secim',
        secenekler: { 'cozum-ortagi': 'Çözüm ortağı', 'bayi-agi-uyesi': 'Bayi Ağı Üyesi' },
      });
      expect(s).toHaveProperty(['properties', 'sonuc', 'properties', 'oran', 'maximum'], 1);
      expect(s).toHaveProperty(['properties', 'sonuc', 'title'], 'Sonuç');
    }
  });
});
