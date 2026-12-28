// @vitest-environment node
/**
 * Kabul cümlesi: Taslak teklif düzenlenir. Her teklif yeni taslağa kopyalanır ve kaynağı bilinir.
 * Müşteri açık sayfada teklifi bir kez onaylar. Kabul edilen teklif kullanıcı isteyince fırsata işlenir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { teklifIzi } from './crmEpostaGonderimleri';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<[number, string]> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return [sonuc.durum, sonuc.kod];
}

function dolu<T>(deger: T | undefined): T {
  if (deger === undefined) throw new Error('Yanıt boş');
  return deger;
}

const alanlar = (miktar = 3, ek: Record<string, unknown> = {}) => ({
  sunum: 'toplam',
  para_birimi: 'TRY',
  gecerlilik_tarihi: '2026-12-15',
  kalemler: [{ urun_kodu: 'URN-0002', miktar, iskonto_yuzdesi: 7 }],
  ...ek,
});
const yol = (kod: string) => ({ params: { path: { kod } } });
const getir = async (kod: string) => dolu((await api.GET('/crm/teklifler/{kod}', yol(kod))).data);
const ekle = async (ek: { kaynak_teklif?: string } = {}, firsat = 'FRS-0001') =>
  dolu(
    (
      await api.POST('/crm/teklifler', {
        body: { firsat_kodu: firsat, alanlar: alanlar(), ...ek },
      })
    ).data,
  );
const duzenle = (kod: string, surum: string, yeni = alanlar(5)) =>
  api.PUT('/crm/teklifler/{kod}', { ...yol(kod), body: { alanlar: yeni, surum } });
const kabulEt = async () => {
  const { surum } = await getir('TKL-0001');
  await api.PATCH('/crm/teklifler/{kod}', { ...yol('TKL-0001'), body: { durum: 'kabul', surum } });
  return getir('TKL-0001');
};
const paylas = async (kod: string) =>
  dolu((await api.POST('/crm/teklifler/{kod}/baglanti', yol(kod))).data).belirtec;
const ac = async (belirtec: string) =>
  dolu((await api.GET('/teklif-baglantisi/{belirtec}', { params: { path: { belirtec } } })).data);
const onayla = (belirtec: string, belge_surumu: string) =>
  api.POST('/teklif-baglantisi/{belirtec}/onay', {
    params: { path: { belirtec } },
    body: { belge_surumu },
  });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: teklifi düzenleme ve kopyalama', () => {
  it('taslağı düzenler, eski sürümü ve gönderilen teklifi reddeder', async () => {
    ornekRolSec('ortak');
    const taslak = await ekle();
    expect(taslak.form_degerleri).toEqual(alanlar());
    const { data } = await duzenle(taslak.kod, taslak.surum);
    expect(data).toMatchObject({ kod: taslak.kod, durum: 'taslak' });
    expect(data?.kalemler[0]?.miktar).toBe(5);
    expect(await hataAl(duzenle(taslak.kod, taslak.surum))).toEqual([409, 'surum-eski']);
    expect(await hataAl(duzenle('TKL-0001', '1'))).toEqual([409, 'teklif-taslak-degil']);
    ornekRolSec('muhasebe');
    expect((await hataAl(duzenle(taslak.kod, taslak.surum)))[0]).toBe(403);
    ornekRolSec('ag-lideri');
    expect((await hataAl(duzenle(taslak.kod, taslak.surum)))[0]).toBe(404);
  });

  it('paylaşılan taslak düzenlenince müşteri yeni belgeyi görür', async () => {
    ornekRolSec('ortak');
    const taslak = await ekle();
    const belirtec = await paylas(taslak.kod);
    const once = await ac(belirtec);
    await duzenle(taslak.kod, (await getir(taslak.kod)).surum);
    const sonra = await ac(belirtec);
    expect(sonra.belge_html).not.toBe(once.belge_html);
    expect(await hataAl(onayla(belirtec, once.onay.belge_surumu))).toEqual([409, 'teklif-degisti']);
  });

  it('kopya kaynağını bilir, görülemeyen teklif kaynak olmaz', async () => {
    ornekRolSec('ortak');
    expect(await getir('TKL-0001')).toMatchObject({ kaynak_teklif: null, firsat_acik: true });
    expect(await ekle({ kaynak_teklif: 'TKL-0001' })).toMatchObject({
      durum: 'taslak',
      kaynak_teklif: 'TKL-0001',
    });
    // Görülen eski teklif başka bir müşterinin teklifine başlangıç olur.
    expect(await ekle({ kaynak_teklif: 'TKL-0001' }, 'FRS-0002')).toMatchObject({
      firsat_kodu: 'FRS-0002',
      kaynak_teklif: 'TKL-0001',
    });
    expect((await hataAl(ekle({ kaynak_teklif: 'TKL-0002' })))[0]).toBe(404);
  });

  it('kapanan ürün ve geçmiş gün form değerlerine gelmez', async () => {
    ornekRolSec('ortak');
    const urun = crmDeposu().urunler.find((u) => u.kod === 'URN-0002');
    if (urun) urun.etkin = false;
    const kayit = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
    if (kayit) kayit.gecerlilik_tarihi = '2026-11-10';
    expect((await getir('TKL-0001')).form_degerleri).toEqual({
      sunum: 'toplam',
      para_birimi: 'TRY',
      gecerlilik_tarihi: null,
      kalemler: [{ miktar: 2, iskonto_yuzdesi: 0 }],
    });
  });
});

describe('CRM örnek API: müşterinin onayı', () => {
  it('ilk açılmayı ve onayı bir kez bildirir, fırsatı değiştirmez', async () => {
    ornekRolSec('ortak');
    const belirtec = await paylas('TKL-0001');
    oturumuKapat();
    const musteriBildirimleri = () =>
      crmDeposu()
        .bildirimler.map((x) => x.cumle)
        .filter((cumle) => cumle.startsWith('Müşteri TKL-0001'));
    const acik = await ac(belirtec);
    await ac(belirtec);
    expect(musteriBildirimleri()).toHaveLength(1);
    expect(acik.onay).toMatchObject({
      durum: 'bekliyor',
      cumle: 'Onayınız teklifi hazırlayan ekibe iletilir. Bu onay ödeme değildir.',
    });
    expect(acik.onay.toplam_cumlesi).toMatch(/^Teklifin KDV dahil toplamı .+₺\.$/);
    const { data } = await onayla(belirtec, acik.onay.belge_surumu);
    expect(data?.onay).toMatchObject({
      durum: 'onaylandi',
      cumle: 'Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.',
    });
    await onayla(belirtec, acik.onay.belge_surumu);
    expect(musteriBildirimleri()).toEqual([
      'Müşteri TKL-0001 numaralı teklifin sayfasını ilk kez açtı.',
      'Müşteri TKL-0001 numaralı teklifi web sayfasından onayladı.',
    ]);
    oturumDurumunuSifirla();
    ornekRolSec('ortak');
    const teklif = await getir('TKL-0001');
    expect(teklif).toMatchObject({ durum: 'kabul', firsat_acik: true });
    expect(teklif.baglanti?.acilma_cumlesi).toBe(
      'Müşteri sayfayı ilk kez 18 Kasım 2026 Çarşamba günü açtı.',
    );
    const firsat = await api.GET('/crm/firsatlar/{kod}', yol('FRS-0001'));
    expect(firsat.data?.hareketler[0]?.cumle).toBe('Müşteri teklifi web sayfasından onayladı.');
  });

  it('iptal edilen bağlantıyı ve reddedilen teklifi onaylatmaz', async () => {
    ornekRolSec('ortak');
    const belirtec = await paylas('TKL-0001');
    const { belge_surumu } = (await ac(belirtec)).onay;
    const kayit = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
    if (kayit) kayit.durum = 'red';
    expect((await ac(belirtec)).onay.durum).toBe('kapali');
    expect(await hataAl(onayla(belirtec, belge_surumu))).toEqual([409, 'teklif-kapandi']);
    await api.DELETE('/crm/teklifler/{kod}/baglanti', yol('TKL-0001'));
    expect(await hataAl(onayla(belirtec, belge_surumu))).toEqual([404, 'baglanti-gecersiz']);
  });
});

describe('CRM örnek API: kabul edilen teklifi fırsata işleme', () => {
  const isle = (surum: string, firsat_surumu: string, ek: { tutar?: number } = {}) =>
    api.POST('/crm/teklifler/{kod}/firsata-isle', {
      ...yol('TKL-0001'),
      body: { surum, firsat_surumu, ...ek },
    });

  it('satışçının yazdığı tutarı kaydeder, geçersiz tutarı reddeder', async () => {
    ornekRolSec('ortak');
    const firsat = dolu(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001'));
    firsat.tutar = 80000;
    const { surum, firsat_onerisi } = await kabulEt();
    const firsatSurumu = firsat_onerisi?.firsat_surumu ?? '';
    for (const tutar of [0, -5, 0.001, 1e13]) {
      expect(await hataAl(isle(surum, firsatSurumu, { tutar }))).toEqual([400, 'tutar-gecersiz']);
    }
    expect(firsat).toMatchObject({ asama: 'teklif', tutar: 80000 });
    await isle(surum, firsatSurumu, { tutar: 80000 });
    expect(firsat).toMatchObject({ asama: 'kazanildi', tutar: 80000 });
  });

  it('tutarı ve aşamayı yalnız istek gelince birlikte yazar', async () => {
    ornekRolSec('ortak');
    const once = await getir('TKL-0001');
    expect(once.firsat_onerisi).toBeNull();
    expect(await hataAl(isle(once.surum, '1'))).toEqual([409, 'teklif-kabul-degil']);
    const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    if (firsat) firsat.tutar = 80000;
    const kabul = await kabulEt();
    const oneri = kabul.firsat_onerisi;
    expect(oneri).toMatchObject({
      firsat_tutari: 80000,
      yeni_tutar: (kabul.ara_toplam ?? 0) - (kabul.iskonto_tutari ?? 0),
      doviz: null,
    });
    expect(firsat).toMatchObject({ asama: 'teklif', tutar: 80000 });
    expect(await hataAl(isle(kabul.surum, 'eski'))).toEqual([409, 'surum-eski']);
    const { data } = await isle(kabul.surum, oneri?.firsat_surumu ?? '');
    expect(data).toMatchObject({ firsat_acik: false, firsat_onerisi: null });
    expect(firsat).toMatchObject({ asama: 'kazanildi', tutar: oneri?.yeni_tutar });
    expect(await hataAl(isle(kabul.surum, '1'))).toEqual([409, 'firsat-kapali']);
    ornekRolSec('muhasebe');
    expect((await hataAl(isle(kabul.surum, '1')))[0]).toBe(403);
  });
});

describe('CRM örnek API: seçenekli teklif', () => {
  it('sunucuyla aynı fiyat metnini yazar ve yalnız seçilen paketin tutarını önerir', async () => {
    ornekRolSec('ortak');
    const kalemler = [
      { urun_kodu: 'URN-0001', miktar: 1, kapsam: 'Aylık, 100 kullanıcı' },
      { urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 12.5 },
    ];
    const govde = (ek: Record<string, unknown> = {}) => ({
      body: { firsat_kodu: 'FRS-0001', alanlar: alanlar(1, { sunum: 'secenek', kalemler, ...ek }) },
    });
    const dovizli = dolu(
      (await api.POST('/crm/teklifler/onizle', govde({ para_birimi: 'USD' }))).data,
    );
    expect(dovizli.kalemler[0]?.fiyat_metni).toBe('$600,00 + KDV');
    let t = dolu((await api.POST('/crm/teklifler', govde())).data);
    expect(t).toMatchObject({ genel_toplam: null, ara_toplam: null, secilen_paket: null });
    expect(t.kalemler[1]).toMatchObject({
      sira: 2,
      haric_tutar: 84000,
      fiyat_metni: '84.000 TL + KDV',
      notlar: ['2 adet', 'Fiyattan %12,5 iskonto düşüldü.'],
    });
    const yaz = (durum: 'gonderildi' | 'kabul', paket?: number) =>
      api.PATCH('/crm/teklifler/{kod}', {
        ...yol(t.kod),
        body: { durum, surum: t.surum, ...(paket ? { paket } : {}) },
      });
    t = dolu((await yaz('gonderildi')).data);
    expect(await hataAl(yaz('kabul'))).toEqual([400, 'paket-secin']);
    expect(await hataAl(yaz('kabul', 3))).toEqual([400, 'paket-secin']);
    t = dolu((await yaz('kabul', 2)).data);
    expect(t).toMatchObject({ secilen_paket: 2, firsat_onerisi: { yeni_tutar: 84000 } });
  });
});

describe('CRM örnek API: elle kabulde sabitlenen belge', () => {
  const ortakKosul = (yazi: string) => {
    crmDeposu().eposta.alanlar.teklif_kosullari = yazi;
  };

  it.each(['süre', 'iptal'])(
    'müşterinin gördüğü belgeyi sabitler, bağlantı kapansa da (%s)',
    async (neden) => {
      ornekRolSec('ortak');
      ortakKosul('Müşterinin gördüğü koşul.');
      await paylas('TKL-0001');
      ortakKosul('Müşterinin görmediği koşul.');
      const baglanti = crmDeposu().teklifBaglantilari.find((b) => b.teklif_kodu === 'TKL-0001');
      if (neden === 'iptal') await api.DELETE('/crm/teklifler/{kod}/baglanti', yol('TKL-0001'));
      else if (baglanti) baglanti.bitis_tarihi = '2026-01-01';
      await kabulEt();
      const belge = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001')?.kabul_belgesi;
      expect(belge).toContain('Müşterinin gördüğü koşul.');
      expect(belge).not.toContain('Müşterinin görmediği koşul.');
    },
  );

  it('giden e-postanın belgesi kapanan bağlantıdan önce gelir', async () => {
    ornekRolSec('ortak');
    await paylas('TKL-0001');
    await api.DELETE('/crm/teklifler/{kod}/baglanti', yol('TKL-0001'));
    crmDeposu().eposta.gonderimler.push({
      kod: 'EPG-9001',
      anahtar: 'deneme',
      durum: 'gonderildi',
      zaman: '2026-11-18',
      tur: 'teklif',
      kayit_turu: 'firsat',
      kayit_kodu: 'FRS-0001',
      teklif: 'TKL-0001',
      teklif_izi: teklifIzi('TKL-0001'),
      belge_html: '<p>Giden belge</p>',
    });
    await kabulEt();
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    expect(kayit?.kabul_belgesi).toBe('<p>Giden belge</p>');
  });
});
