// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { yuklenenBelgeleriSifirla } from './odemeler';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function yukle(belgeNo: string, dosya: File | null) {
  return api.POST('/belgeler', {
    body: { belge_no: belgeNo, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('belge_no', belgeNo);
      if (dosya) form.append('dosya', dosya);
      return form;
    },
  });
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  yuklenenBelgeleriSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('ödemeler örnek API', () => {
  it('ortağa vergi dökümüyle kendi ödemelerini verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/odemeler');
    const talepler = data?.odeme_talepleri ?? [];
    expect(talepler.length).toBeGreaterThan(0);
    expect(new Set(talepler.map((t) => t.ortak_kodu))).toEqual(new Set(['istoc-cozum-05']));
    const ekim = talepler.find((t) => t.ay === '2026-10');
    expect(ekim).toMatchObject({ durum: 'bekliyor', odeme_tarihi: '2026-11-30' });
    expect(ekim?.dokum).toEqual({
      kdv_haric: 72826.7,
      kdv_orani: 0.2,
      kdv: 14565.34,
      stopaj_orani: 0,
      stopaj: 0,
      odenecek: 87392.04,
    });
  });

  it('yönetim ekibi projenin bütün ödemelerini görür', async () => {
    ornekRolSec('muhasebe');
    const { data } = await api.GET('/odemeler');
    const ortaklar = new Set(data?.odeme_talepleri.map((t) => t.ortak_kodu));
    expect(ortaklar.size).toBeGreaterThan(5);
  });

  it('bordro ödemesinde vergi dökümü boş gelir', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/odemeler');
    const bordro = data?.odeme_talepleri.find((t) => t.odeme_bicimi === 'bordro');
    expect(bordro?.dokum).toBeNull();
  });
});

describe('belgeler örnek API', () => {
  it('ortağa kesmesi gereken faturayı adımlar ve tutarlarla verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/belgeler');
    expect(data?.ortak_belge_turu).toBe('fatura');
    const kesilmeli = data?.belgeler.find((b) => b.durum === 'kesilmeli');
    expect(kesilmeli).toMatchObject({
      no: 'BL-2026-10-0005',
      tur: 'fatura',
      fatura: { kdv_haric: 72826.7, kdv: 14565.34, toplam: 87392.04 },
      dosya: null,
    });
    expect(kesilmeli?.adimlar.length).toBeGreaterThanOrEqual(5);
    expect(kesilmeli?.aciklama).toContain('Ekim 2026');
  });

  it('yönetim ekibinde ortak belge türü boştur', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/belgeler');
    expect(data?.ortak_belge_turu).toBeNull();
  });

  it('ortak belgeyi yükler, belge eşleşmeye geçer ve ödeme belgesi gelir', async () => {
    ornekRolSec('ortak');
    const dosya = new File(['%PDF-1.4'], 'ekim-faturasi.pdf', { type: 'application/pdf' });
    const { data } = await yukle('BL-2026-10-0005', dosya);
    expect(data).toMatchObject({
      durum: 'yuklendi',
      dosya: { ad: 'ekim-faturasi.pdf', tur: 'application/pdf', yuklenme_tarihi: '2026-11-18' },
    });
    const odemeler = await api.GET('/odemeler');
    const ekim = odemeler.data?.odeme_talepleri.find((t) => t.no === 'OT-2026-10-0005');
    expect(ekim?.belge_durumu).toBe('geldi');
  });

  it('yanlış türdeki dosyayı Türkçe mesajla reddeder', async () => {
    ornekRolSec('ortak');
    const dosya = new File(['merhaba'], 'not.txt', { type: 'text/plain' });
    const hata = await hataAl(yukle('BL-2026-10-0005', dosya));
    expect(hata.durum).toBe(400);
    expect(hata.mesaj).toBe('Dosya PDF, XML, JPG ya da PNG olmalı.');
  });

  it('5 MB üstündeki dosyayı reddeder', async () => {
    ornekRolSec('ortak');
    const dosya = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'buyuk.pdf', {
      type: 'application/pdf',
    });
    const hata = await hataAl(yukle('BL-2026-10-0005', dosya));
    expect(hata.mesaj).toBe('Dosya en çok 5 MB olmalı.');
  });

  it('dosya seçilmezse reddeder', async () => {
    ornekRolSec('ortak');
    const hata = await hataAl(yukle('BL-2026-10-0005', null));
    expect(hata.mesaj).toBe('Yüklemek için bir dosya seçin.');
  });

  it('ödemeyle eşleşmiş belgeye yeni dosya yüklenemez', async () => {
    ornekRolSec('ortak');
    const dosya = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    const hata = await hataAl(yukle('BL-2026-09-0004', dosya));
    expect(hata.durum).toBe(409);
  });

  it('yönetim ekibi belge yükleyemez', async () => {
    ornekRolSec('sahip');
    const dosya = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    const hata = await hataAl(yukle('BL-2026-10-0005', dosya));
    expect(hata.durum).toBe(403);
  });
});
