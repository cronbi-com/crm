// @vitest-environment node
/**
 * Kabul cümlesi: Müşteri desteği talepleri ve müşterileri yönetir. Fırsatı ve teklifi yalnız okur.
 * Hakediş bilgisini hiçbir uçtan alamaz. Kurallar backend ile aynıdır.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from './crm';
import { isleyiciler } from './isleyiciler';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const KOK = 'http://localhost/api/v1';
const BEN = 'personel:destek@ornek.test';

interface Yanit {
  durum: number;
  govde: Record<string, unknown>;
}

async function istek(yontem: string, yol: string, govde?: unknown): Promise<Yanit> {
  const yanit = await fetch(`${KOK}/${yol}`, {
    method: yontem,
    headers: { 'content-type': 'application/json' },
    ...(govde === undefined ? {} : { body: JSON.stringify(govde) }),
  });
  // Bazı uçlar dosya ya da boş yanıt döner. Onların gövdesi okunmaz.
  const okunan = (await yanit.json().catch(() => ({}))) as Record<string, unknown>;
  return { durum: yanit.status, govde: okunan };
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('destek'));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

/** İşleyici tablosundaki yolu denenebilir adrese çevirir. */
const adresler = (yontem: string) =>
  isleyiciler.flatMap((i) => {
    const { method, path } = i.info as { method?: unknown; path?: unknown };
    if (method !== yontem || typeof path !== 'string') return [];
    return [path.replace(/^.*\/api\/v1\//, '').replace(/:[A-Za-z]+/g, 'YOK-0001')];
  });

const HAKEDIS =
  /^(hakedis|ozet|hareketler|musteriler|ortaklar|ag|profil|baglantilar|yonetim|ay-kapanisi|takvim|odemeler|belgeler|vergi|karlilik|turler|kural-|sema|senaryolar|taslaklar|suzgec|aciklama|rapor|asistan\/(isler|arama)|dashboard\/hakedis)/;

describe('müşteri desteği örnek API', () => {
  it('hakediş uçlarının hepsinde 403 alır', async () => {
    let denenen = 0;
    for (const yontem of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const yol of adresler(yontem).filter((y) => HAKEDIS.test(y))) {
        const yanit = await istek(yontem, yol, yontem === 'GET' ? undefined : {});
        expect([yontem, yol, yanit.durum]).toEqual([yontem, yol, 403]);
        denenen += 1;
      }
    }
    expect(denenen).toBeGreaterThan(45);
  });

  it('öteki okuma uçlarının hiçbirinde 500 almaz', async () => {
    for (const yol of adresler('GET').filter((y) => !HAKEDIS.test(y))) {
      const yanit = await istek('GET', yol);
      expect(yanit.durum, yol).toBeLessThan(500);
    }
    for (const yol of ['bugun', 'dashboard', 'crm/firsatlar', 'crm/destek/rapor', 'crm/urunler']) {
      expect((await istek('GET', yol)).durum, yol).toBe(200);
    }
  });

  it('satış raporunu ve satış toplamını görmez', async () => {
    for (const yol of [
      'crm/rapor',
      'crm/huni',
      'crm/pivot?satir=sorumlu',
      'crm/rapor/temsilciler',
      'crm/liste-hunisi?liste=kisi',
    ]) {
      expect((await istek('GET', yol)).durum, yol).toBe(403);
    }
    expect((await istek('GET', 'crm/liste-hunisi?liste=gorev')).durum).toBe(200);
    const pano = (await istek('GET', 'crm/firsatlar')).govde as unknown as Sema<'CrmFirsatPanosu'>;
    expect([pano.ozet.acik_tutar, pano.ozet.kazanilan_tutar]).toEqual([null, null]);
    expect(pano.asamalar.every((a) => a.toplam_tutar === null)).toBe(true);
    expect(pano.firsatlar[0]?.tutar).toBeGreaterThan(0);
  });

  it('fırsatı ve teklifi değiştiremez, içe aktaramaz ve sorumlu değiştiremez', async () => {
    const redler: [string, string, unknown, string][] = [
      ['POST', 'crm/firsatlar', { alanlar: {} }, 'salt-okur'],
      ['PATCH', 'crm/firsatlar/FRS-0002', { asama: 'teklif', surum: '1' }, 'salt-okur'],
      ['POST', 'crm/adaylar/ADY-0001/donustur', { surum: '1', alanlar: {} }, 'salt-okur'],
      ['POST', 'crm/teklifler', { firsat_kodu: 'FRS-0002', alanlar: {} }, 'salt-okur'],
      ['PATCH', 'crm/teklifler/TKF-0001', { durum: 'kabul', surum: '1' }, 'salt-okur'],
      ['POST', 'crm/teklifler/TKF-0001/baglanti', {}, 'salt-okur'],
      [
        'POST',
        'crm/eposta/gonder',
        { tur: 'teklif', kayit_turu: 'firsat', kayit_kodu: 'FRS-0002', teklif_kodu: 'TKF-0001' },
        'salt-okur',
      ],
      ['POST', 'crm/ice-aktar', { tur: 'aday', csv: 'ad' }, 'yetki-yok'],
      ['PATCH', 'crm/adaylar/ADY-0001', { sahip_kodu: 'istoc-cozum-03', surum: '1' }, 'yetki-yok'],
      [
        'POST',
        'crm/toplu-islemler',
        {
          kayit_turu: 'firsat',
          islem: 'asama',
          degerler: { asama: 'teklif' },
          kayitlar: [{ kod: 'FRS-0002', surum: '1' }],
        },
        'salt-okur',
      ],
    ];
    for (const [yontem, yol, govde, kod] of redler) {
      const yanit = await istek(yontem, yol, govde);
      expect([yontem, yol, yanit.durum, yanit.govde.kod]).toEqual([yontem, yol, 403, kod]);
    }
  });

  it('sorumlusu olmayan yeni talebi hemen öğrenir, kendi açtığını öğrenmez', async () => {
    const haberler = () =>
      crmDeposu().bildirimler.filter((x) => x.alici === BEN && x.kayit_turu === 'talep').length;
    const alanlar = {
      konu: 'Kurulum sorusu',
      aciklama: 'Müşteri soruyor.',
      kategori: 'satis-sonrasi',
      musteri_eposta: 'musteri@ornek.test',
    };
    const once = haberler();
    ornekRolSec('sahip');
    expect((await istek('POST', 'crm/destek/talepler', { alanlar })).durum).toBe(201);
    expect(haberler()).toBe(once + 1);
    ornekRolSec('destek');
    expect((await istek('POST', 'crm/destek/talepler', { alanlar })).durum).toBe(201);
    expect(haberler()).toBe(once + 1);
  });

  it('telefon menüsü taleple başlar ve göremediği ekranı önermez', async () => {
    const tercih = (await istek('GET', 'crm/menu-tercihi')).govde as {
      sekmeler: string[];
      secenekler: string[];
    };
    expect(tercih.sekmeler).toEqual(['crm-destek', 'crm-gorevler']);
    for (const ekran of ['crm-raporlar', 'hakedis-aylar', 'musteriler']) {
      expect(tercih.secenekler).not.toContain(ekran);
    }
  });

  it('asistan tutar söylemez', async () => {
    for (const soru of [
      'Bu ay ne ödeyeceğim?',
      'Hakedişler ne kadar?',
      'Hangi kararlar bekliyor?',
    ]) {
      const yanit = await istek('POST', 'asistan/sor', { soru });
      expect(yanit.durum).toBe(200);
      expect(JSON.stringify(yanit.govde)).not.toMatch(/₺|\d TL/);
    }
    expect((await istek('GET', 'asistan/oneriler')).govde).toEqual({ oneriler: [] });
  });
});
