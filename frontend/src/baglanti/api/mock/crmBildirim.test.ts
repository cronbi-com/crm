// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı kendi bildirimlerini görür ve okundu yapar. Sunucu günü gelen görevi
 * hatırlatır. Aday atanınca, teklif kabul ya da reddedilince ve başkası dosya ekleyince bildirir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const liste = async () => (await api.GET('/crm/bildirimler')).data;

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: bildirimler', () => {
  it('ortağa günü gelen ve geçen görevlerini hatırlatır, sayıyı cümleyle söyler', async () => {
    ornekRolSec('ortak');
    const veri = await liste();
    expect(veri?.okunmamis_sayisi).toBe(5);
    expect(veri?.cumle).toBe('5 okunmamış bildiriminiz var.');
    expect(veri?.okunmamis.map((b) => [b.tur, b.kayit_kodu, b.cumle])).toEqual([
      ['hatirlatma', 'FRS-0003', '“Sözleşme taslağını gönderin.” görevinin günü bugün.'],
      ['hatirlatma', 'ADY-0004', '“Adayı yeniden arayın.” görevinin günü bugün.'],
      ['hatirlatma', 'ADY-0001', '“Adayı arayın.” görevinin günü bugün.'],
      ['hatirlatma', 'FRS-0001', '“Teklifin cevabını sorun.” görevinin günü geçti.'],
      ['hatirlatma', 'ADY-0002', '“Fiyat listesini gönderin.” görevinin günü geçti.'],
    ]);
    expect(veri?.okunmamis[4]).toMatchObject({
      kayit_turu: 'aday',
      kayit_adi: 'Mehmet Öztürk',
      tarih: '2026-11-16',
      okundu: false,
    });
    expect(veri?.okunmus.map((b) => [b.tur, b.kayit_kodu])).toEqual([['atama', 'ADY-0005']]);
    // İkinci istek aynı hatırlatmayı yeniden üretmez.
    expect((await liste())?.okunmamis_sayisi).toBe(5);
  });

  it('bildirimi tek tek ve toplu okundu yapar, başkasının bildirimini bulamaz', async () => {
    ornekRolSec('ortak');
    const ilk = (await liste())?.okunmamis[0];
    const okuma = await api.PATCH('/crm/bildirimler/{kod}', {
      params: { path: { kod: ilk?.kod ?? '' } },
      body: { okundu: true },
    });
    expect(okuma.data?.okundu).toBe(true);
    expect((await liste())?.okunmamis_sayisi).toBe(4);
    const toplu = await api.POST('/crm/bildirimler/okundu');
    expect(toplu.data?.okunmamis).toEqual([]);
    expect(toplu.data?.cumle).toBe('Okunmamış bildiriminiz yok.');
    expect(toplu.data?.okunmus).toHaveLength(6);
    ornekRolSec('ag-lideri');
    const baskasi = api.PATCH('/crm/bildirimler/{kod}', {
      params: { path: { kod: ilk?.kod ?? '' } },
      body: { okundu: false },
    });
    expect((await hataAl(baskasi)).durum).toBe(404);
  });

  it('görev tamamlanınca hatırlatması okundu olur', async () => {
    ornekRolSec('ortak');
    await liste();
    await api.PATCH('/crm/gorevler/{kod}', {
      params: { path: { kod: 'GRV-0002' } },
      body: { durum: 'tamamlandi', surum: '1' },
    });
    const veri = await liste();
    expect(veri?.okunmamis_sayisi).toBe(4);
    expect(veri?.okunmus.map((b) => b.kayit_kodu)).toContain('ADY-0002');
  });

  it('aday atanınca yeni sorumluya bildirir', async () => {
    ornekRolSec('sahip');
    await api.PATCH('/crm/adaylar/{kod}', {
      params: { path: { kod: 'ADY-0008' } },
      body: { sahip_kodu: 'istoc-cozum-05', surum: '1' },
    });
    // Yönetim ekibinin kendi bildirimi yoktur.
    expect((await liste())?.cumle).toBe('Okunmamış bildiriminiz yok.');
    ornekRolSec('ortak');
    const ilk = (await liste())?.okunmamis[0];
    expect(ilk).toMatchObject({
      tur: 'atama',
      cumle: 'Murat Bey “Ozan Tekin” adlı adayı size atadı.',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0008',
    });
  });

  it('teklif kabul edilince ve başkası dosya ekleyince kaydın sorumlusuna bildirir', async () => {
    ornekRolSec('sahip');
    await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'kabul', surum: '1' },
    });
    await api.POST('/crm/ekler', {
      body: { kayit_turu: 'firsat', kayit_kodu: 'FRS-0001', dosya: '' },
      bodySerializer: () => {
        const form = new FormData();
        form.append('kayit_turu', 'firsat');
        form.append('kayit_kodu', 'FRS-0001');
        form.append('dosya', new File(['%PDF'], 'sozlesme.pdf'));
        return form;
      },
    });
    ornekRolSec('ortak');
    const yeni = (await liste())?.okunmamis.slice(0, 2);
    expect(yeni?.map((b) => [b.tur, b.kayit_turu, b.kayit_kodu, b.cumle])).toEqual([
      [
        'dosya',
        'firsat',
        'FRS-0001',
        'Murat Bey “Akın Mobilya yıllık paket” kaydınıza “sozlesme.pdf” dosyasını ekledi.',
      ],
      ['teklif', 'teklif', 'TKL-0001', 'TKL-0001 numaralı teklif kabul edildi.'],
    ]);
    expect(yeni?.[1]?.kayit_adi).toBe('TKL-0001 numaralı teklif');
  });

  it('kullanıcının kendi işi kendisine bildirim üretmez', async () => {
    ornekRolSec('ortak');
    const once = (await liste())?.okunmamis_sayisi;
    await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'red', surum: '1' },
    });
    expect((await liste())?.okunmamis_sayisi).toBe(once);
  });
});

describe('CRM örnek API: okunmamış bildirim sayısı', () => {
  const sayi = async () => (await api.GET('/crm/bildirimler/sayi')).data;

  it('menü için yalnız sayıyı ve cümleyi verir, okundukça sayı düşer', async () => {
    ornekRolSec('ortak');
    expect(await sayi()).toEqual({ okunmamis_sayisi: 5, cumle: '5 okunmamış bildiriminiz var.' });
    const ilk = (await liste())?.okunmamis[0];
    await api.PATCH('/crm/bildirimler/{kod}', {
      params: { path: { kod: ilk?.kod ?? '' } },
      body: { okundu: true },
    });
    expect((await sayi())?.okunmamis_sayisi).toBe(4);
    await api.POST('/crm/bildirimler/okundu');
    expect(await sayi()).toEqual({ okunmamis_sayisi: 0, cumle: 'Okunmamış bildiriminiz yok.' });
  });

  it('her kullanıcı yalnız kendi sayısını görür', async () => {
    ornekRolSec('sahip');
    expect((await sayi())?.okunmamis_sayisi).toBe(0);
  });
});

describe('CRM örnek API: bildirim tercihleri', () => {
  const YOL = '/crm/bildirimler/tercihler';
  const oku = async () => {
    const { data } = await api.GET(YOL);
    if (!data) throw new Error('Tercih bekleniyordu');
    return data;
  };
  const satir = { tur: 'atama', eposta: true, anlik: false } as const;

  it('kapalı başlar, yalnız gönderilen türü ve yalnız o kullanıcıda değiştirir', async () => {
    ornekRolSec('ortak');
    const ilk = await oku();
    expect(ilk.surum).toBe('0');
    expect(ilk.turler.some((x) => x.eposta || x.anlik)).toBe(false);
    await api.PUT(YOL, { body: { surum: ilk.surum, turler: [satir] } });
    const { data } = await api.PUT(YOL, {
      body: { surum: '1', turler: [{ tur: 'talep', eposta: false, anlik: true }] },
    });
    expect(data?.turler.filter((x) => x.eposta || x.anlik)).toEqual([
      satir,
      { tur: 'talep', eposta: false, anlik: true },
    ]);
    ornekRolSec('ag-lideri');
    expect((await oku()).surum).toBe('0');
  });

  it('eski sürümü 409, bozuk isteği 400 ile reddeder', async () => {
    ornekRolSec('muhasebe');
    await api.PUT(YOL, { body: { surum: '0', turler: [satir] } });
    const eski = await hataAl(api.PUT(YOL, { body: { surum: '0', turler: [satir] } }));
    expect([eski.durum, eski.kod]).toEqual([409, 'surum-eski']);
    for (const turler of [[], [satir, satir]]) {
      const bozuk = await hataAl(api.PUT(YOL, { body: { surum: '1', turler } }));
      expect([bozuk.durum, bozuk.kod]).toEqual([400, 'tercih-gecersiz']);
    }
  });
});
