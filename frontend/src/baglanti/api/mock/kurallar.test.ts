// @vitest-environment node
/**
 * Kabul cümlesi: Sahip taslağı kaydeder, senaryoyu çalıştırır ve taslağı yayınlar.
 * Sunucu blok anlatımlarını yazar ve yayın engelini tek cümleyle söyler.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { blokOzetiYaz, kuralDurumu, kuralDurumunuSifirla } from './kurallar';
import { kuralSetleri, turler } from './veri';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function kuralAl(tur: string, surum: number) {
  return api.GET('/turler/{tur}/kurallar/{surum}', { params: { path: { tur, surum } } });
}

type Blok = { tur: Parameters<typeof blokOzetiYaz>[0]; ayarlar: Record<string, unknown> };

function kaydet(tur: string, surum: number, yururluk_tarihi: string | null, bloklar: Blok[]) {
  return api.PUT('/turler/{tur}/kurallar/{surum}', {
    params: { path: { tur, surum } },
    body: { yururluk_tarihi, bloklar },
  });
}

function yayinla(tur: string, surum: number) {
  return api.PATCH('/turler/{tur}/kurallar/{surum}', {
    params: { path: { tur, surum } },
    body: { durum: 'onayli' },
  });
}

const PRIM_BLOGU: Blok = {
  tur: 'maas-prim',
  ayarlar: { maas_alt: 50000, maas_ust: 60000, kota_carpani: 2.5, prim_orani: 0.05 },
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  kuralDurumunuSifirla();
});
afterAll(() => sunucu.close());

describe('blok anlatımları', () => {
  // Bu tohum metinleri tek cümleyle yazılamaz. Üretilen metin tohum cümlelerini kapsar.
  // Koşullu kural istenen "Eğer ... ise ... olsun." biçimiyle yazılır.
  const KAPSAYAN = new Set(['maas-prim']);
  const FARKLI = new Set(['kosullu-kural']);

  it('tohum blok ayarları tohum anlatımlarını yeniden üretir', () => {
    for (const kural of kuralSetleri) {
      const katkilar = turler.find((t) => t.kod === kural.tur)?.katkilar;
      for (const blok of kural.bloklar) {
        const metin = blokOzetiYaz(blok.tur, blok.ayarlar, { katkilar });
        if (FARKLI.has(blok.tur)) continue;
        if (KAPSAYAN.has(blok.tur)) {
          for (const cumle of blok.aciklama.split(/(?<=\.) /)) expect(metin).toContain(cumle);
        } else {
          expect(metin, `${kural.tur} ${blok.tur}`).toBe(blok.aciklama);
        }
      }
    }
  });

  it('koşullu kuralı yalın cümleyle anlatır', () => {
    expect(
      blokOzetiYaz('kosullu-kural', {
        kosul: {
          and: [
            { '==': [{ var: 'ortak_turu' }, 'marka-elcisi'] },
            { '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] },
          ],
        },
        sonuc: { tanistirma_gecerli: true },
      }),
    ).toBe(
      'Eğer ortak türü Marka elçisi ise ve bağlantıya tıklamadan satışa geçen gün en çok 120 gün ise tanıştırma geçerli olsun.',
    );
    expect(
      blokOzetiYaz('kosullu-kural', {
        kosul: {
          or: [
            { '>': [{ var: 'aylik_tahsilat' }, 100000] },
            { '!=': [{ var: 'katki' }, 'kapatir'] },
          ],
        },
        sonuc: { oran: 0.1, hakedis_dogmasin: true },
      }),
    ).toBe(
      'Eğer ortağın aylık tahsilatı 100.000 ₺ değerinden fazlaysa veya katkı Satışı kapatma değilse oran %10 olsun ve hakediş doğmasın.',
    );
    expect(blokOzetiYaz('kosullu-kural', { kosul: { foo: 1 }, sonuc: {} })).toBe(
      'Bu bloğun ayarları kaydedildi.',
    );
    expect(blokOzetiYaz('takip-suresi', { gecerlilik_ay: 'altı' })).toBe(
      'Bu bloğun ayarları kaydedildi.',
    );
  });

  it('bütün blok türlerini anlatır', () => {
    expect(blokOzetiYaz('ag-payi', { seviye_oranlari: [0.05, 0.02] })).toBe(
      'Bir üst ortak %5 alır. İki üst ortak %2 alır.',
    );
    expect(blokOzetiYaz('pay-bolme', { yontem: 'esit_bolunur' })).toBe(
      'İki kişi varsa pay eşit bölünür.',
    );
    expect(blokOzetiYaz('geri-alma', { iade_edilen_odeme: 'ters_kayit' })).toBe(
      'Ödenen hakediş ters kayıtla geri alınır.',
    );
    expect(
      blokOzetiYaz('odeme-takvimi', {
        ilk_odeme_orani: 1,
        ilk_odeme_gunu: 10,
        asgari_tutar: 500.5,
      }),
    ).toBe(
      'Müşterinin ödemesinden sonraki 10. gün hakedişin tamamı ödenir. Tutar ay kapanınca kesinleşir. Vade erken gelirse taksit, tutar kesinleşince ödenir. İade olursa taksit azalır ya da iptal olur. 500,50 ₺ altındaki ödeme sonraki ödemeye eklenir.',
    );
  });
});

describe('kural sürümleri', () => {
  it('muhasebe okur ama yazamaz, ortak 403 alır', async () => {
    ornekRolSec('muhasebe');
    const { data } = await kuralAl('kadrolu-uzman', 2);
    expect(data?.duzenleyebilir).toBe(false);
    expect(data?.yayin_engeli).toBe('Yalnız işletme sahibi yayınlayabilir.');
    for (const istek of [
      kaydet('kadrolu-uzman', 2, null, [PRIM_BLOGU]),
      yayinla('kadrolu-uzman', 2),
      api.POST('/turler/{tur}/kurallar/{surum}', {
        params: { path: { tur: 'kadrolu-uzman', surum: 1 } },
      }),
    ]) {
      const hata = await hataAl(istek);
      expect(hata.durum).toBe(403);
      expect(hata.mesaj).toBe('Bu işlemi yalnız işletme sahibi yapabilir.');
    }
    ornekRolSec('ortak');
    expect((await hataAl(kuralAl('kadrolu-uzman', 2))).durum).toBe(403);
  });

  it('Sahip taslağı düzenleyebilir, yürürlükteki sürümü düzenleyemez', async () => {
    const { data: taslak } = await kuralAl('kadrolu-uzman', 2);
    expect(taslak).toMatchObject({
      duzenleyebilir: true,
      son_senaryo_no: 'S-0001',
      yayin_engeli: 'Önce yürürlük tarihini seçin.',
    });
    const { data: eski } = await kuralAl('kadrolu-uzman', 1);
    expect(eski).toMatchObject({
      duzenleyebilir: false,
      son_senaryo_no: null,
      yayin_engeli: 'Bu sürüm zaten yayınlandı.',
    });
    const { data: odeme } = await kuralAl('cozum-ortagi', 2);
    expect(odeme?.yayin_engeli).toBe('Yayından önce senaryoyu çalıştırın.');
  });

  it('taslağı kaydeder, anlatımları ve değişiklikleri yeniden yazar', async () => {
    const { data } = await kaydet('cozum-ortagi', 2, '2027-02-01', [
      { tur: 'geri-alma', ayarlar: { iade_edilen_odeme: 'ters_kayit' } },
      { tur: 'takip-suresi', ayarlar: { gecerlilik_ay: 6 } },
      { tur: 'ag-payi', ayarlar: { seviye_oranlari: [0.05] } },
    ]);
    expect(data?.bloklar.map((b) => [b.sira, b.tur, b.ad])).toEqual([
      [1, 'geri-alma', 'Geri alma'],
      [2, 'takip-suresi', 'Takip süresi'],
      [3, 'ag-payi', 'Ağ payı'],
    ]);
    expect(data?.bloklar[0]?.aciklama).toBe('Ödenen hakediş ters kayıtla geri alınır.');
    expect(data?.bloklar[2]?.ayar_semasi).toHaveProperty('properties.seviye_oranlari');
    expect(data?.yururluk_tarihi).toBe('2027-02-01');
    expect(data?.son_senaryo_no).toBeNull();
    expect(data?.degisiklikler).toEqual([
      'Ağ payı bloğu eklendi.',
      'Taban oran bloğu çıkarıldı.',
      'Kota bloğu çıkarıldı.',
      'Kıdem bloğu çıkarıldı.',
      'Pay bölme bloğu çıkarıldı.',
      'Hak kazanma şartı bloğu çıkarıldı.',
      'Geri alma bloğunun ayarları değişti.',
      'Blokların sırası değişti.',
    ]);
  });

  it('aynı bloklar kaydedilirse değişiklik yoktur ve son senaryo boşalır', async () => {
    const { data: v1 } = await kuralAl('kadrolu-uzman', 1);
    const { data } = await kaydet(
      'kadrolu-uzman',
      2,
      null,
      (v1?.bloklar ?? []).map((b) => ({ tur: b.tur, ayarlar: b.ayarlar })),
    );
    expect(data?.degisiklikler).toEqual(['Önceki sürümle aynı.']);
    expect(data?.son_senaryo_no).toBeNull();
  });

  it('geçersiz kayıt 400, onaylı sürüm 409, olmayan sürüm 404 döner', async () => {
    expect((await hataAl(kaydet('kadrolu-uzman', 2, '18.11.2026', []))).durum).toBe(400);
    expect(
      (
        await hataAl(
          kaydet('kadrolu-uzman', 2, null, [{ tur: 'yok-boyle' as Blok['tur'], ayarlar: {} }]),
        )
      ).durum,
    ).toBe(400);
    const onayli = await hataAl(kaydet('kadrolu-uzman', 1, null, [PRIM_BLOGU]));
    expect(onayli.durum).toBe(409);
    expect(onayli.kod).toBe('onayli-surum');
    expect(onayli.mesaj).toBe('Onaylı sürüm değişmez. Yeni taslak açın.');
    expect((await hataAl(kaydet('kadrolu-uzman', 9, null, []))).durum).toBe(404);
  });

  it('yeni taslak açar, açık taslak varsa 409 döner', async () => {
    const acik = await hataAl(
      api.POST('/turler/{tur}/kurallar/{surum}', {
        params: { path: { tur: 'kadrolu-uzman', surum: 1 } },
      }),
    );
    expect(acik.durum).toBe(409);
    expect(acik.kod).toBe('taslak-var');
    expect(acik.mesaj).toBe('Bu türün açık bir taslağı var. Önce o taslağı bitirin.');

    const { data: tur } = await api.POST('/turler', {
      body: {
        ad: 'Deneme Türü',
        aciklama: 'Deneme.',
        katkilar: ['kapatir'],
        odeme_bicimi: 'nakit',
        vergi_profili: 'fatura',
        gorunurluk: {
          alt_seviye_sayisi: 0,
          ad_gorunur: false,
          toplam_gorunur: false,
          musteri_adi_gorunur: false,
        },
        alan_semasi: { type: 'object', properties: {} },
      },
    });
    const kod = tur?.tur.kod ?? '';
    await kaydet(kod, 1, '2027-01-01', [PRIM_BLOGU]);
    await api.POST('/senaryolar', { body: { tur: kod, surum: 1 } });
    await yayinla(kod, 1);
    const { data, response } = await api.POST('/turler/{tur}/kurallar/{surum}', {
      params: { path: { tur: kod, surum: 1 } },
    });
    expect(response.status).toBe(201);
    expect(data).toMatchObject({
      surum: 2,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: 'Sürüm 1 kopyasından açılan taslak.',
      degisiklikler: ['Henüz değişiklik yok.'],
      son_senaryo_no: null,
    });
    expect(data?.bloklar.map((b) => b.tur)).toEqual(['maas-prim']);
  });

  it('yayın engellerini sırayla söyler, engel kalkınca yayınlar', async () => {
    const { data: bugun } = await kaydet('kadrolu-uzman', 2, '2026-11-18', [PRIM_BLOGU]);
    expect(bugun?.yayin_engeli).toBe('Yürürlük tarihi bugünden sonra olmalı.');
    const { data: tarihli } = await kaydet('kadrolu-uzman', 2, '2026-12-01', [PRIM_BLOGU]);
    expect(tarihli?.yayin_engeli).toBe('Yayından önce senaryoyu çalıştırın.');

    const engel = await hataAl(yayinla('kadrolu-uzman', 2));
    expect(engel.durum).toBe(409);
    expect(engel.kod).toBe('yayin-engeli');
    expect(engel.mesaj).toBe('Yayından önce senaryoyu çalıştırın.');

    const yanlis = await hataAl(
      api.PATCH('/turler/{tur}/kurallar/{surum}', {
        params: { path: { tur: 'kadrolu-uzman', surum: 2 } },
        body: { durum: 'taslak' as 'onayli' },
      }),
    );
    expect(yanlis.durum).toBe(400);

    const { data: senaryo } = await api.POST('/senaryolar', {
      body: { tur: 'kadrolu-uzman', surum: 2 },
    });
    const { data: hazir } = await kuralAl('kadrolu-uzman', 2);
    expect(hazir?.son_senaryo_no).toBe(senaryo?.no);
    expect(hazir?.yayin_engeli).toBeNull();

    const { data: yayinda } = await yayinla('kadrolu-uzman', 2);
    expect(yayinda).toMatchObject({ durum: 'onayli', duzenleyebilir: false });
    expect(yayinda?.yayin_engeli).toBe('Bu sürüm zaten yayınlandı.');
    expect((await hataAl(kaydet('kadrolu-uzman', 2, null, [PRIM_BLOGU]))).durum).toBe(409);
  });
});

describe('koşullu kural denetimi ve senaryo durumu', () => {
  const GECERLI_KOSUL = {
    and: [
      { '==': [{ var: 'ortak_turu' }, 'marka-elcisi'] },
      { '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] },
    ],
  };

  function kosulluKaydet(ayarlar: Record<string, unknown>) {
    return kaydet('marka-elcisi', 2, null, [{ tur: 'kosullu-kural', ayarlar }]);
  }

  it('geçerli tohum koşulu kaydedilir', async () => {
    const { data } = await kosulluKaydet({
      kosul: GECERLI_KOSUL,
      sonuc: { tanistirma_gecerli: true },
    });
    expect(data?.bloklar[0]?.tur).toBe('kosullu-kural');
  });

  it.each<[string, Record<string, unknown>]>([
    ['boş ve listesi', { kosul: { and: [] }, sonuc: { tanistirma_gecerli: true } }],
    [
      'boş değer',
      { kosul: { '<=': [{ var: 'tiklamadan_satisa_gun' }, null] }, sonuc: { oran: 0.1 } },
    ],
    ['eksik değer', { kosul: { '<=': [{ var: 'tiklamadan_satisa_gun' }] }, sonuc: { oran: 0.1 } }],
    ['bilinmeyen değişken', { kosul: { '==': [{ var: 'yok_boyle' }, 1] }, sonuc: { oran: 0.1 } }],
    [
      'bilinmeyen işlem',
      { kosul: { in: [{ var: 'tiklamadan_satisa_gun' }, 3] }, sonuc: { oran: 0.1 } },
    ],
    ['eksik sonuç', { kosul: GECERLI_KOSUL }],
  ])('%s için 400 döner', async (_ad, ayarlar) => {
    const hata = await hataAl(kosulluKaydet(ayarlar));
    expect(hata.durum).toBe(400);
    expect(hata.kod).toBe('kosul-gecersiz');
    expect(hata.mesaj).toMatch(/\.$/);
  });

  it('senaryo bitmediyse yayın engeli bunu söyler', async () => {
    await kaydet('kadrolu-uzman', 2, '2026-12-01', [PRIM_BLOGU]);
    const { data: senaryo } = await api.POST('/senaryolar', {
      body: { tur: 'kadrolu-uzman', surum: 2 },
    });
    const kayit = kuralDurumu().senaryolar.find((s) => s.no === senaryo?.no);
    if (!kayit) throw new Error('Senaryo bekleniyordu');
    kayit.durum = 'calisiyor';
    const { data } = await kuralAl('kadrolu-uzman', 2);
    expect(data?.yayin_engeli).toBe('Senaryo henüz bitmedi. Sonucu bekleyin.');
    const engel = await hataAl(yayinla('kadrolu-uzman', 2));
    expect(engel.mesaj).toBe('Senaryo henüz bitmedi. Sonucu bekleyin.');
  });
});

describe('ödeme takvimi ve değişiklik izi', () => {
  const takvim = (taksitler: Array<{ oran: number; gun: number }>): Blok[] => [
    { tur: 'odeme-takvimi', ayarlar: { taksitler } },
  ];

  it('kaydın izinde kişi, zaman, eski ve yeni değer vardır', async () => {
    const ilk = await kuralAl('cozum-ortagi', 2);
    expect(ilk.data?.gecmis).toEqual([]);
    expect(ilk.data?.odeme_takvimi?.taksitler).toEqual([
      { oran: 0.7, gun: 14 },
      { oran: 0.3, gun: 60 },
    ]);
    const { data } = await kaydet(
      'cozum-ortagi',
      2,
      '2027-01-01',
      takvim([
        { oran: 0.5, gun: 10 },
        { oran: 0.5, gun: 40 },
      ]),
    );
    const iz = data?.gecmis[0];
    expect(iz).toMatchObject({ islem: 'kaydedildi', zaman: '2026-11-18T09:00:00' });
    expect(iz?.kisi).toBeTruthy();
    const degisen = iz?.degisiklikler.find((x) => x.alan === 'odeme-takvimi');
    expect(degisen?.eski_deger).toMatchObject({ taksitler: [{ gun: 14 }, { gun: 60 }] });
    expect(degisen?.yeni_deger).toMatchObject({ taksitler: [{ gun: 10 }, { gun: 40 }] });
    expect(degisen?.yeni).toContain('%50');
  });

  it('toplamı %100 olmayan ve ikinci kez eklenen takvimi reddeder', async () => {
    const eksik = await hataAl(
      kaydet('cozum-ortagi', 2, '2027-01-01', takvim([{ oran: 0.9, gun: 14 }])),
    );
    expect(eksik.durum).toBe(400);
    expect(eksik.message).toBe('Taksitlerin toplamı %100 olmalı. Şimdi toplam %90.');
    const tek = takvim([{ oran: 1, gun: 14 }]);
    expect((await hataAl(kaydet('cozum-ortagi', 2, null, [...tek, ...tek]))).durum).toBe(400);
    expect((await kuralAl('cozum-ortagi', 2)).data?.gecmis).toEqual([]);
  });
});
