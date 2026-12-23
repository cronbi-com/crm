// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

/**
 * Kabul cümlesi:
 * Sunucu bekleyen ve yapılan ödemeleri ayrı listeler olarak sayfalar.
 * Özet sayıları, ödeme günlerini ve sayaç cümlesini sunucu verir. Ön yüz hesap yapmaz.
 */
const api = istemciOlustur('http://localhost/api/v1');

type Liste = Sema<'OdemeTalebiListesi'>;
type Durum = 'bekleyen' | 'yapilan';

async function listeAl(durum?: Durum, sayfa?: number): Promise<Liste> {
  const { data } = await api.GET('/odemeler', { params: { query: { durum, sayfa } } });
  if (!data) throw new Error('Yanıt bekleniyordu');
  return data;
}

async function hataAl(adres: string): Promise<ApiHatasi> {
  const sonuc = await api
    .GET(adres as '/odemeler')
    .then(() => null)
    .catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

async function butunSayfalar(durum: Durum): Promise<Liste[]> {
  const ilk = await listeAl(durum, 1);
  const sayfalar = [ilk];
  for (let s = 2; s <= (ilk.sayfa_sayisi ?? 1); s += 1) sayfalar.push(await listeAl(durum, s));
  return sayfalar;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('ödemeler örnek API: liste, sayfa ve özet', () => {
  it('yönetim ekibine bekleyen listenin ilk sayfasını ve sayaç cümlesini verir', async () => {
    ornekRolSec('sahip');
    const liste = await listeAl('bekleyen');
    expect(liste.odeme_talepleri).toHaveLength(12);
    expect(liste.odeme_talepleri.every((t) => t.durum !== 'odendi')).toBe(true);
    expect(liste).toMatchObject({
      toplam: 28,
      gorunen: 12,
      sayfa: 1,
      sayfa_sayisi: 3,
      cumle: '28 ödemenin 12 tanesi görünüyor.',
    });
    const gunler = liste.odeme_talepleri.map((t) => t.odeme_tarihi);
    expect([...gunler].sort()).toEqual(gunler);
  });

  it('son sayfada kalan satırları ve tam sayacı verir', async () => {
    ornekRolSec('sahip');
    const liste = await listeAl('bekleyen', 3);
    expect(liste.odeme_talepleri).toHaveLength(4);
    expect(liste).toMatchObject({
      gorunen: 28,
      sayfa: 3,
      cumle: '28 ödemenin 28 tanesi görünüyor.',
    });
  });

  it('son sayfadan sonraki sayfada boş liste verir', async () => {
    ornekRolSec('sahip');
    const liste = await listeAl('bekleyen', 9);
    expect(liste.odeme_talepleri).toEqual([]);
    expect(liste.gunler).toEqual([]);
    expect(liste).toMatchObject({ toplam: 28, gorunen: 28, sayfa: 9, sayfa_sayisi: 3 });
  });

  it('özeti listeye ve sayfaya bağlı olmadan verir', async () => {
    ornekRolSec('sahip');
    const bekleyen = await listeAl('bekleyen');
    const yapilan = await listeAl('yapilan', 2);
    expect(bekleyen.durum_ozeti).toEqual(yapilan.durum_ozeti);
    expect(bekleyen.durum_ozeti).toMatchObject({
      bekleyen_sayisi: 28,
      yapilan_sayisi: 305,
      cok_ortakli: true,
      belge_bekleyen_ay: null,
      siradaki_odeme_tarihi: bekleyen.odeme_talepleri[0]?.odeme_tarihi,
    });
    expect(bekleyen.durum_ozeti?.siradaki?.no).toBe(bekleyen.odeme_talepleri[0]?.no);
    expect(yapilan.ozet).toEqual(bekleyen.ozet);
  });

  it('bekleyen toplamı bütün bekleyen ödemelerin hakediş toplamıdır', async () => {
    ornekRolSec('sahip');
    const sayfalar = await butunSayfalar('bekleyen');
    const satirlar = sayfalar.flatMap((s) => s.odeme_talepleri);
    expect(satirlar).toHaveLength(28);
    expect(new Set(satirlar.map((t) => t.no)).size).toBe(28);
    const toplam = satirlar.reduce((t, s) => t + s.tutar, 0);
    expect(sayfalar[0]?.durum_ozeti?.bekleyen_toplam).toBeCloseTo(toplam, 2);
  });

  it('yapılan listede yeni ödeme önce gelir ve aynı günde ad sırası kullanılır', async () => {
    ornekRolSec('sahip');
    const liste = await listeAl('yapilan');
    expect(liste.odeme_talepleri).toHaveLength(12);
    expect(liste.odeme_talepleri.every((t) => t.durum === 'odendi')).toBe(true);
    expect(liste).toMatchObject({ toplam: 305, sayfa_sayisi: 26 });
    const gunler = liste.odeme_talepleri.map((t) => t.odeme_tarihi);
    expect([...gunler].sort().reverse()).toEqual(gunler);
    const ilkGun = liste.odeme_talepleri.filter((t) => t.odeme_tarihi === gunler[0]);
    const adlar = ilkGun.map((t) => t.ortak_adi);
    expect([...adlar].sort((a, b) => a.localeCompare(b, 'tr'))).toEqual(adlar);
  });

  it('gün başlıkları sayfadaki satırların günleridir ve günün bütün ödemelerini sayar', async () => {
    ornekRolSec('sahip');
    const sayfalar = await butunSayfalar('yapilan');
    const satirlar = sayfalar.flatMap((s) => s.odeme_talepleri);
    expect(satirlar).toHaveLength(305);
    for (const sayfa of sayfalar) {
      const beklenen = [...new Set(sayfa.odeme_talepleri.map((t) => t.odeme_tarihi))];
      expect(sayfa.gunler?.map((g) => g.odeme_tarihi)).toEqual(beklenen);
      for (const gun of sayfa.gunler ?? []) {
        const gununSatirlari = satirlar.filter((t) => t.odeme_tarihi === gun.odeme_tarihi);
        expect(gun.sayi).toBe(gununSatirlari.length);
        expect(gun.toplam).toBeCloseTo(
          gununSatirlari.reduce((t, s) => t + s.tutar, 0),
          2,
        );
      }
    }
  });

  it('ortağa kendi sıradaki ödemesini ve belgesi beklenen ayı verir', async () => {
    ornekRolSec('ortak');
    const liste = await listeAl('bekleyen');
    expect(liste.odeme_talepleri).toHaveLength(1);
    expect(liste.durum_ozeti).toMatchObject({
      bekleyen_sayisi: 1,
      bekleyen_toplam: 72826.7,
      siradaki_odeme_tarihi: '2026-11-30',
      belge_bekleyen_ay: '2026-10',
      yapilan_sayisi: 19,
      cok_ortakli: false,
    });
    expect(liste.durum_ozeti?.siradaki?.dokum?.odenecek).toBe(87392.04);
    expect(liste.gunler).toEqual([{ odeme_tarihi: '2026-11-30', sayi: 1, toplam: 72826.7 }]);
    expect(liste.cumle).toBe('1 ödemenin 1 tanesi görünüyor.');
  });

  it('ortağın yapılan listesi iki sayfadır', async () => {
    ornekRolSec('ortak');
    const ilk = await listeAl('yapilan');
    const ikinci = await listeAl('yapilan', 2);
    expect(ilk.odeme_talepleri).toHaveLength(12);
    expect(ikinci.odeme_talepleri).toHaveLength(7);
    expect(ikinci.cumle).toBe('19 ödemenin 19 tanesi görünüyor.');
    expect(ilk.odeme_talepleri.every((t) => t.dokum !== undefined)).toBe(true);
  });

  it('ağ lideri yalnız kendi ödemelerini görür', async () => {
    ornekRolSec('ag-lideri');
    const liste = await listeAl('bekleyen');
    expect(liste.durum_ozeti?.cok_ortakli).toBe(false);
    expect(new Set(liste.odeme_talepleri.map((t) => t.ortak_kodu)).size).toBeLessThanOrEqual(1);
  });

  it('liste istenmezse eski cevabı verir: bütün talepler gelir, sayfa bilgisi gelmez', async () => {
    ornekRolSec('ortak');
    const liste = await listeAl();
    expect(liste.odeme_talepleri).toHaveLength(20);
    expect(liste.sayfa).toBeUndefined();
    expect(liste.gunler).toBeUndefined();
    expect(liste.cumle).toBeUndefined();
    expect(liste.durum_ozeti?.bekleyen_sayisi).toBe(1);
  });

  it('geçersiz liste ya da sayfa için 400 verir', async () => {
    ornekRolSec('sahip');
    const durum = await hataAl('/odemeler?durum=hepsi');
    expect(durum.durum).toBe(400);
    expect(durum.kod).toBe('durum-gecersiz');
    const sayfa = await hataAl('/odemeler?durum=bekleyen&sayfa=0');
    expect(sayfa.durum).toBe(400);
    expect(sayfa.kod).toBe('sayfa-gecersiz');
    const yazi = await hataAl('/odemeler?durum=bekleyen&sayfa=iki');
    expect(yazi.kod).toBe('sayfa-gecersiz');
  });
});
