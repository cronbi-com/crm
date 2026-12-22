// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı kaydına dosya ekler, dosyayı indirir ve siler.
 * Sunucu dosyanın boyutunu ve türünü denetler, adını temizler ve kaydın geçmişine yazar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Tur = Sema<'CrmKayitTuru'>;

function ekle(tur: Tur, kod: string, dosya: File | null) {
  return api.POST('/crm/ekler', {
    body: { kayit_turu: tur, kayit_kodu: kod, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('kayit_turu', tur);
      form.append('kayit_kodu', kod);
      if (dosya) form.append('dosya', dosya);
      return form;
    },
  });
}

const liste = async (tur: Tur, kod: string) =>
  (await api.GET('/crm/ekler', { params: { query: { kayit_turu: tur, kayit_kodu: kod } } })).data;

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const pdf = (ad: string, boyut = 2048) =>
  new File([new Uint8Array(boyut).fill(37)], ad, { type: 'application/pdf' });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: dosya ekleri', () => {
  it('ortak adayına dosya ekler, sunucu adı temizler ve geçmişe yazar', async () => {
    ornekRolSec('ortak');
    const once = await liste('aday', 'ADY-0002');
    expect(once?.ekler).toEqual([]);
    expect(once?.kural_cumlesi).toBe(
      'Dosya en çok 10 MB olabilir. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT dosyası ekleyebilirsiniz.',
    );
    expect(once?.izinli_uzantilar).toContain('.pdf');
    const yanit = await ekle('aday', 'ADY-0002', pdf('../../Fiyat   listesi?.PDF'));
    expect(yanit.response.status).toBe(201);
    expect(yanit.data).toMatchObject({
      kod: 'EKL-0003',
      ad: 'Fiyat listesi.pdf',
      boyut: 2048,
      boyut_cumlesi: 'Dosya 2 KB boyutunda.',
      tur: 'application/pdf',
      siz: true,
      tarih: '2026-11-18',
      silinebilir: true,
    });
    expect((await liste('aday', 'ADY-0002'))?.ekler.map((e) => e.ad)).toEqual([
      'Fiyat listesi.pdf',
    ]);
    const aday = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0002' } } });
    expect(aday.data?.hareketler[0]).toMatchObject({
      tur: 'dosya',
      cumle: 'Dosya eklediniz.',
      ozet: 'Fiyat listesi.pdf',
    });
  });

  it('yönetim ekibi ortağın dosyasını görür ve kimin eklediğini okur', async () => {
    ornekRolSec('sahip');
    const ekler = (await liste('firsat', 'FRS-0001'))?.ekler ?? [];
    expect(ekler.map((e) => [e.kod, e.ad, e.siz, e.silinebilir])).toEqual([
      ['EKL-0001', 'Kesif-notlari.txt', false, true],
    ]);
    expect(ekler[0]?.ekleyen_adi.length).toBeGreaterThan(0);
    expect(ekler[0]?.boyut_cumlesi).toMatch(/^Dosya \d+ bayt boyutunda\.$/);
  });

  it('büyük dosyayı, boş dosyayı ve izinsiz türü yalın cümleyle reddeder', async () => {
    ornekRolSec('ortak');
    const buyuk = await hataAl(ekle('aday', 'ADY-0002', pdf('buyuk.pdf', 10 * 1024 * 1024 + 1)));
    expect([buyuk.durum, buyuk.mesaj]).toEqual([400, 'Dosya en çok 10 MB olabilir.']);
    const bos = await hataAl(ekle('aday', 'ADY-0002', pdf('bos.pdf', 0)));
    expect([bos.durum, bos.mesaj]).toEqual([400, 'Dosya boş. Başka bir dosya seçin.']);
    const yok = await hataAl(ekle('aday', 'ADY-0002', null));
    expect([yok.durum, yok.mesaj]).toEqual([400, 'Bir dosya seçin.']);
    const tur = await hataAl(
      ekle('aday', 'ADY-0002', new File(['MZ'], 'kur.exe', { type: 'application/pdf' })),
    );
    expect([tur.durum, tur.mesaj]).toEqual([
      400,
      'Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin.',
    ]);
    expect((await liste('aday', 'ADY-0002'))?.ekler).toEqual([]);
  });

  it('başka ortağın kaydını ve dosyasını bulunamadı sayar', async () => {
    ornekRolSec('ortak');
    expect((await hataAl(liste('aday', 'ADY-0008'))).durum).toBe(404);
    expect((await hataAl(ekle('aday', 'ADY-0008', pdf('a.pdf')))).durum).toBe(404);
    // EKL-0002 başka ortağın kurumuna bağlıdır.
    const indirme = api.GET('/crm/ekler/{kod}', { params: { path: { kod: 'EKL-0002' } } });
    expect((await hataAl(indirme)).durum).toBe(404);
    const silme = api.DELETE('/crm/ekler/{kod}', { params: { path: { kod: 'EKL-0002' } } });
    expect((await hataAl(silme)).durum).toBe(404);
  });

  it('dosyayı aynı baytlarla indirir, siler ve silinen dosyayı bulamaz', async () => {
    ornekRolSec('ortak');
    const eklenen = (await ekle('kurum', 'KRM-0001', pdf('sozlesme.pdf', 300))).data;
    const kod = eklenen?.kod ?? '';
    const indirme = await api.GET('/crm/ekler/{kod}', {
      params: { path: { kod } },
      parseAs: 'arrayBuffer',
    });
    const baytlar = new Uint8Array(indirme.data ?? new ArrayBuffer(0));
    expect(baytlar).toHaveLength(300);
    expect(baytlar[0]).toBe(37);
    expect(indirme.response.headers.get('content-disposition')).toContain('sozlesme.pdf');
    expect(indirme.response.headers.get('x-content-type-options')).toBe('nosniff');
    const silme = await api.DELETE('/crm/ekler/{kod}', { params: { path: { kod } } });
    expect(silme.response.status).toBe(204);
    expect((await liste('kurum', 'KRM-0001'))?.ekler).toEqual([]);
    const yeniden = api.DELETE('/crm/ekler/{kod}', { params: { path: { kod } } });
    expect((await hataAl(yeniden)).durum).toBe(404);
  });
});

describe('CRM örnek API: destek talebinin dosyaları', () => {
  it('ortak görebildiği talebe dosya ekler, sorumlusu olduğu talebin dosyasını siler', async () => {
    ornekRolSec('ortak');
    expect((await liste('talep', 'TLP-0001'))?.ekler).toEqual([]);
    const eklenen = await ekle('talep', 'TLP-0001', pdf('ekran-goruntusu.pdf', 512));
    expect(eklenen.response.status).toBe(201);
    expect(eklenen.data).toMatchObject({ ad: 'ekran-goruntusu.pdf', siz: true, silinebilir: true });
    expect((await liste('talep', 'TLP-0001'))?.ekler.map((e) => e.ad)).toEqual([
      'ekran-goruntusu.pdf',
    ]);
    const silme = await api.DELETE('/crm/ekler/{kod}', {
      params: { path: { kod: eklenen.data?.kod ?? '' } },
    });
    expect(silme.response.status).toBe(204);
  });

  it('göremediği talebi bulunamadı sayar, muhasebe talebe dosya ekleyemez', async () => {
    ornekRolSec('ortak');
    // TLP-0007 başka ortağın adayına bağlıdır.
    expect((await hataAl(liste('talep', 'TLP-0007'))).durum).toBe(404);
    expect((await hataAl(ekle('talep', 'TLP-0007', pdf('a.pdf')))).durum).toBe(404);
    ornekRolSec('muhasebe');
    expect((await liste('talep', 'TLP-0007'))?.ekler).toEqual([]);
    const hata = await hataAl(ekle('talep', 'TLP-0007', pdf('a.pdf')));
    expect([hata.durum, hata.kod]).toEqual([403, 'salt-okur']);
  });

  it('talebe dosya eklenince denetim kaydına yazar ve sorumluya bildirir', async () => {
    ornekRolSec('sahip');
    await ekle('talep', 'TLP-0001', pdf('cozum.pdf'));
    const denetim = (await api.GET('/crm/denetim-kaydi', { params: { query: { eylem: 'dosya' } } }))
      .data;
    expect(denetim?.kayitlar[0]).toMatchObject({
      cumle: 'Murat Bey “Fatura ekranı açılmıyor” talebine “cozum.pdf” dosyasını ekledi.',
      kayit_kodu: 'TLP-0001',
    });
    ornekRolSec('ortak');
    const bildirim = (await api.GET('/crm/bildirimler')).data?.okunmamis[0];
    expect(bildirim).toMatchObject({
      tur: 'dosya',
      kayit_turu: 'talep',
      kayit_kodu: 'TLP-0001',
      cumle: 'Murat Bey “Fatura ekranı açılmıyor” talebine “cozum.pdf” dosyasını ekledi.',
    });
  });

  it('görev ve not talebe bağlanmaz', async () => {
    ornekRolSec('sahip');
    const gorev = await hataAl(
      api.POST('/crm/gorevler', {
        body: {
          kayit_turu: 'talep',
          kayit_kodu: 'TLP-0001',
          alanlar: { baslik: 'Arayın.', bitis_tarihi: '2026-11-20' },
        },
      }),
    );
    expect(gorev.durum).toBe(400);
    const not = await hataAl(
      api.POST('/crm/notlar', {
        body: { kayit_turu: 'talep', kayit_kodu: 'TLP-0001', metin: 'Not.' },
      }),
    );
    expect(not.durum).toBe(400);
  });
});
