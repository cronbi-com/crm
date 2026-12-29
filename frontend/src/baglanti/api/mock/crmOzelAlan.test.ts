// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi aday formuna alan ekler, alanı düzenler ve kapatır.
 * Aday formu, aday sayfası ve dışa aktarma açık alanları kendiliğinden gösterir.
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

const liste = async () => (await api.GET('/crm/ozel-alanlar')).data;
const ekle = (alanlar: Record<string, unknown>) =>
  api.POST('/crm/ozel-alanlar', { body: { alanlar } });
const adaySemasi = async () => {
  const { data } = await api.GET('/crm/sema/{form}', { params: { path: { form: 'aday' } } });
  return data?.sema as {
    required: string[];
    properties: Record<string, Record<string, unknown>>;
  };
};
const adayCsv = async () =>
  (await api.GET('/crm/disa-aktar', { params: { query: { tur: 'aday' } }, parseAs: 'text' }))
    .data ?? '';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: özel alan tanımları', () => {
  it('işletme sahibine alanları türüyle ve cümlesiyle verir, başkasına vermez', async () => {
    const veri = await liste();
    expect(veri?.cumle).toBe('Bütün formlarda 2 özel alan açık.');
    expect(veri?.gruplar[0]?.cumle).toBe('Aday formunda 2 özel alan açık.');
    expect(veri?.alanlar.map((a) => [a.anahtar, a.tur_adi, a.etkin])).toEqual([
      ['calisan_sayisi', 'Sayı', true],
      ['ilgilendigi_paket', 'Seçim', true],
    ]);
    expect(veri?.alanlar[1]).toMatchObject({
      secenekler: ['Başlangıç', 'Mağaza', 'Kurumsal'],
      cumle: 'Seçim alanı. Doldurmak zorunlu değil.',
    });
    for (const rol of ['muhasebe', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await hataAl(liste())).durum).toBe(403);
      expect((await hataAl(ekle({ etiket: 'Bölge', tur: 'metin' }))).durum).toBe(403);
    }
  });

  it('yeni alan aday formunda, aday sayfasında ve dışa aktarmada görünür', async () => {
    const yanit = await ekle({
      etiket: 'Karar günü',
      tur: 'tarih',
      zorunlu: false,
    });
    expect(yanit.response.status).toBe(201);
    expect(yanit.data).toMatchObject({
      anahtar: 'karar_gunu',
      tur: 'tarih',
      etkin: true,
      cumle: 'Tarih alanı. Doldurmak zorunlu değil.',
    });
    await ekle({ etiket: 'Bayi mi?', tur: 'evet-hayir' });
    const sema = await adaySemasi();
    expect(sema.properties.karar_gunu).toMatchObject({
      type: 'string',
      format: 'date',
      title: 'Karar günü',
    });
    expect(sema.properties.bayi_mi).toMatchObject({ type: 'boolean', title: 'Bayi mi?' });
    const aday = await api.POST('/crm/adaylar', {
      body: {
        alanlar: {
          ad: 'Zeki Demir',
          kurum_adi: 'Demir Nalbur',
          eposta: 'zeki@demir.test',
          kaynak: 'fuar',
          sahip_kodu: 'istoc-cozum-05',
          karar_gunu: '2026-12-01',
          bayi_mi: true,
        },
      },
    });
    expect(aday.data?.aday.ozel_alanlar).toEqual([
      { anahtar: 'karar_gunu', etiket: 'Karar günü', deger: '1 Aralık 2026 Salı' },
      { anahtar: 'bayi_mi', etiket: 'Bayi mi?', deger: 'Evet' },
    ]);
    const satirlar = (await adayCsv())
      .replace(/^\ufeff/, '')
      .trim()
      .split('\r\n');
    expect(satirlar[0]).toBe(
      'Kod;Ad;Kurum;Telefon;E-posta;Durum;Sorumlu;Kayıt günü;Şehir;İlçe;İş merkezi;Çalışan sayısı;İlgilendiği paket;Karar günü;Bayi mi?',
    );
    expect(satirlar.find((s) => s.startsWith('ADY-0002;'))).toMatch(/;12;Mağaza;;$/);
    expect(satirlar.at(-1)).toMatch(/;;;2026-12-01;Evet$/);
  });

  it('seçim alanı seçenek ister, zorunlu alan aday formunda zorunlu olur', async () => {
    const eksik = await hataAl(ekle({ etiket: 'Bölge', tur: 'secim' }));
    expect([eksik.durum, eksik.mesaj]).toEqual([
      400,
      'Seçim alanı için en az 2 seçenek yazın. Her seçeneği ayrı satıra yazın.',
    ]);
    const ayni = await hataAl(ekle({ etiket: 'çalışan sayısı', tur: 'sayi' }));
    expect([ayni.durum, ayni.mesaj]).toEqual([409, 'Bu formda bu adla bir alan zaten var.']);
    const yanit = await ekle({
      etiket: 'Bölge',
      tur: 'secim',
      secenekler: 'Marmara\nEge\n\nEge',
      zorunlu: true,
    });
    expect(yanit.data).toMatchObject({
      anahtar: 'bolge',
      secenekler: ['Marmara', 'Ege'],
      cumle: 'Seçim alanı. Doldurmak zorunlu.',
    });
    const sema = await adaySemasi();
    expect(sema.required).toContain('bolge');
    expect(sema.properties.bolge).toMatchObject({
      enum: ['marmara', 'ege'],
      'x-etiketler': { marmara: 'Marmara', ege: 'Ege' },
    });
    const adaysiz = await hataAl(
      api.POST('/crm/adaylar', {
        body: {
          alanlar: {
            ad: 'Zeki Demir',
            kurum_adi: 'Demir Nalbur',
            eposta: 'zeki@demir.test',
            kaynak: 'fuar',
            sahip_kodu: 'istoc-cozum-05',
          },
        },
      }),
    );
    expect(adaysiz.mesaj).toBe('Bölge alanını doldurun.');
  });

  it('alanı düzenler, kapatır ve yeniden açar. Kapalı alan görünmez, değeri silinmez', async () => {
    const paket = (await liste())?.alanlar[1];
    const duzenleme = await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'ilgilendigi_paket' } },
      body: {
        alanlar: { etiket: 'Paket', secenekler: 'Başlangıç\nMağaza\nKurumsal\nBayi' },
        surum: paket?.surum ?? '',
      },
    });
    expect(duzenleme.data).toMatchObject({
      etiket: 'Paket',
      secenekler: ['Başlangıç', 'Mağaza', 'Kurumsal', 'Bayi'],
    });
    // Eski seçeneklerin kodu değişmez. Böylece kayıtlı değerler bozulmaz.
    expect((await adaySemasi()).properties.ilgilendigi_paket?.enum).toEqual([
      'baslangic',
      'magaza',
      'kurumsal',
      'bayi',
    ]);
    const eski = await hataAl(
      api.PATCH('/crm/ozel-alanlar/{anahtar}', {
        params: { path: { anahtar: 'ilgilendigi_paket' } },
        body: { etkin: false, surum: paket?.surum ?? '' },
      }),
    );
    expect(eski.durum).toBe(409);
    const kapatma = await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'ilgilendigi_paket' } },
      body: { etkin: false, surum: duzenleme.data?.surum ?? '' },
    });
    expect(kapatma.data?.etkin).toBe(false);
    expect((await liste())?.gruplar[0]?.cumle).toBe('Aday formunda 1 özel alan açık.');
    expect((await adaySemasi()).properties.ilgilendigi_paket).toBeUndefined();
    const aday = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0002' } } });
    expect(aday.data?.aday.ozel_alanlar.map((a) => a.anahtar)).toEqual(['calisan_sayisi']);
    expect(await adayCsv()).not.toContain('Paket');
    const acma = await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'ilgilendigi_paket' } },
      body: { etkin: true, surum: kapatma.data?.surum ?? '' },
    });
    expect(acma.data?.etkin).toBe(true);
    const yeniden = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0002' } } });
    expect(yeniden.data?.aday.ozel_alanlar[1]).toEqual({
      anahtar: 'ilgilendigi_paket',
      etiket: 'Paket',
      deger: 'Mağaza',
    });
    const yok = api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      params: { path: { anahtar: 'boyle_alan_yok' } },
      body: { etkin: false, surum: '1' },
    });
    expect((await hataAl(yok)).durum).toBe(404);
  });
});
