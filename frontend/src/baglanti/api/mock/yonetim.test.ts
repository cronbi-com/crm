// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ayKapanislariniSifirla } from './yonetim';

const api = istemciOlustur('http://localhost/api/v1');
const EKIM = '2026-10';

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

function kapanisGetir(ay = EKIM) {
  return api.GET('/yonetim/ay-kapanisi/{ay}', { params: { path: { ay } } });
}

function baslat(ay = EKIM) {
  return api.POST('/ay-kapanisi/{ay}/baslat', { params: { path: { ay } } });
}

function ilerlet(islem: 'kapat' | 'odeme_talebi_ac', ay = EKIM) {
  return api.PATCH('/yonetim/ay-kapanisi/{ay}', {
    params: { path: { ay } },
    body: { islem },
  });
}

async function talepleriAc(): Promise<void> {
  await baslat();
  await ilerlet('kapat');
  await ilerlet('odeme_talebi_ac');
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ayKapanislariniSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('ay kapanışı durum makinesi', () => {
  it('Ekim 2026 açık ve kapatılabilir başlar, Sahip sıradaki işi yapabilir', async () => {
    const { data } = await kapanisGetir();
    expect(data).toMatchObject({
      ay: EKIM,
      durum: 'acik',
      kapatilabilir: true,
      engeller: [],
      farklar: [],
      sonraki_islem: 'on_kapanis',
      islem_yapabilir: true,
    });
    expect(data?.gecmis.map((a) => a.durum)).toEqual(['acik']);
  });

  it('Kasım 2026 bitmediği için kapatılamaz ve başlatma 409 döner', async () => {
    const { data } = await kapanisGetir('2026-11');
    expect(data?.kapatilabilir).toBe(false);
    expect(data?.sonraki_islem).toBeNull();
    expect(data?.engeller[0]).toContain('henüz bitmedi');
    expect((await hataAl(baslat('2026-11'))).durum).toBe(409);
  });

  it('ön kapanış farkları sunucudan gelir ve toplamı düzeltir', async () => {
    const { data: once } = await kapanisGetir();
    const { data } = await baslat();
    expect(data?.durum).toBe('on_kapanis');
    expect(data?.sonraki_islem).toBe('kapat');
    expect(data?.farklar.length).toBe(2);
    const [iade, gec] = data?.farklar ?? [];
    expect(iade?.fark).toBeLessThan(0);
    expect(gec?.fark).toBeGreaterThan(0);
    expect(data?.duzeltme_toplami).toBeCloseTo((iade?.fark ?? 0) + (gec?.fark ?? 0), 2);
    expect(data?.toplam_hakedis).toBeCloseTo(
      (once?.toplam_hakedis ?? 0) + (data?.duzeltme_toplami ?? 0),
      2,
    );
    expect(data?.baslatan).toBe('Murat Bey');
    expect(data?.gecmis.map((a) => a.durum)).toEqual(['acik', 'on_kapanis']);
  });

  it('açık → ön kapanış → onaylı → ödeme talebi açıldı sırasını izler', async () => {
    await baslat();
    expect((await ilerlet('kapat')).data?.durum).toBe('onayli');
    const { data } = await ilerlet('odeme_talebi_ac');
    expect(data?.durum).toBe('odeme_talebi_acildi');
    expect(data?.sonraki_islem).toBeNull();
    expect(data?.gecmis.map((a) => a.durum)).toEqual([
      'acik',
      'on_kapanis',
      'onayli',
      'odeme_talebi_acildi',
    ]);
  });

  it('sıra dışı adım 409 döner', async () => {
    expect((await hataAl(ilerlet('kapat'))).durum).toBe(409);
    await baslat();
    expect((await hataAl(baslat())).durum).toBe(409);
    expect((await hataAl(ilerlet('odeme_talebi_ac'))).durum).toBe(409);
  });

  it('yalnız Sahip başlatır ve kapatır, muhasebe ödeme taleplerini açar', async () => {
    ornekRolSec('muhasebe');
    const { data } = await kapanisGetir();
    expect(data?.islem_yapabilir).toBe(false);
    expect((await hataAl(baslat())).durum).toBe(403);
    ornekRolSec('sahip');
    await baslat();
    ornekRolSec('muhasebe');
    expect((await hataAl(ilerlet('kapat'))).durum).toBe(403);
    ornekRolSec('sahip');
    await ilerlet('kapat');
    ornekRolSec('muhasebe');
    expect((await kapanisGetir()).data?.islem_yapabilir).toBe(true);
    expect((await ilerlet('odeme_talebi_ac')).data?.durum).toBe('odeme_talebi_acildi');
  });

  it('ortak ve ağ lideri kapanışı göremez', async () => {
    for (const rol of ['ortak', 'ag-lideri'] as const) {
      ornekRolSec(rol);
      expect((await hataAl(kapanisGetir())).durum).toBe(403);
    }
  });

  it('yanlış gövde 400 döner', async () => {
    const yanlis = api.PATCH('/yonetim/ay-kapanisi/{ay}', {
      params: { path: { ay: EKIM } },
      body: { islem: 'on_kapanis' },
    });
    expect((await hataAl(yanlis)).durum).toBe(400);
  });
});

describe('kararlar', () => {
  it('kapanış kararı en öndedir ve seçeneği yoktur', async () => {
    const { data } = await api.GET('/yonetim/kararlar');
    const ilk = data?.kararlar[0];
    expect(ilk).toMatchObject({ tur: 'ay_kapanisi', secenekler: [], durum: 'bekliyor' });
    expect(ilk?.adres).toBe('/yonetim/ay-kapanisi/2026-10');
    expect(data?.bekleyen_sayisi).toBe(data?.kararlar.filter((k) => k.durum === 'bekliyor').length);
  });

  it('Ekim ödeme kararı talepler açılınca görünür, kapanış kararı kalkar', async () => {
    const once = (await api.GET('/yonetim/kararlar')).data?.kararlar ?? [];
    expect(once.some((k) => k.tur === 'odeme_talebi')).toBe(false);
    await talepleriAc();
    const sonra = (await api.GET('/yonetim/kararlar')).data?.kararlar ?? [];
    expect(sonra.some((k) => k.tur === 'ay_kapanisi')).toBe(false);
    const odeme = sonra.find((k) => k.tur === 'odeme_talebi');
    expect(odeme?.etki?.cumle).toContain('{{tutar}}');
    expect(odeme?.secenekler).toEqual(['onayla', 'reddet']);
  });

  it('her karar neden ve iki seçenek taşır, etki tutarı artı yazılır', async () => {
    const { data } = await api.GET('/yonetim/kararlar');
    const kural = data?.kararlar.find((k) => k.no === 'K-0002');
    expect(kural?.neden.length).toBeGreaterThan(0);
    expect(kural?.secenekler).toEqual(['onayla', 'reddet']);
    expect(kural?.etki?.tutar).toBeGreaterThan(0);
    expect(kural?.etki?.cumle).toContain('daha az');
  });

  it('Sahip karar verir, bekleyen sayısı ve özet sayısı birlikte düşer', async () => {
    const { data: once } = await api.GET('/yonetim/kararlar');
    const { data: ozetOnce } = await api.GET('/ozet');
    const { data } = await api.PATCH('/yonetim/kararlar', {
      body: { no: 'K-0002', secim: 'onayla' },
    });
    expect(data?.durum).toBe('onaylandi');
    expect(data?.secenekler).toEqual([]);
    const { data: sonra } = await api.GET('/yonetim/kararlar');
    expect(sonra?.bekleyen_sayisi).toBe((once?.bekleyen_sayisi ?? 0) - 1);
    const { data: ozetSonra } = await api.GET('/ozet');
    if (ozetOnce?.tur === 'yonetim' && ozetSonra?.tur === 'yonetim') {
      expect(ozetSonra.bekleyen_karar_sayisi).toBe((ozetOnce.bekleyen_karar_sayisi ?? 0) - 1);
    }
    expect(
      (await hataAl(api.PATCH('/yonetim/kararlar', { body: { no: 'K-0002', secim: 'reddet' } })))
        .durum,
    ).toBe(409);
  });

  it('muhasebe kararları görür ama karar veremez', async () => {
    ornekRolSec('muhasebe');
    const { data } = await api.GET('/yonetim/kararlar');
    expect(data?.kararlar.every((k) => k.secenekler.length === 0)).toBe(true);
    const yasak = await hataAl(
      api.PATCH('/yonetim/kararlar', { body: { no: 'K-0002', secim: 'onayla' } }),
    );
    expect(yasak.durum).toBe(403);
  });

  it('kapanış kararı karar ucundan verilemez', async () => {
    const hata = await hataAl(
      api.PATCH('/yonetim/kararlar', { body: { no: 'K-AK-2026-10', secim: 'onayla' } }),
    );
    expect(hata.durum).toBe(409);
  });
});

describe('ödeme talepleri', () => {
  it('ay verilmezse Ekim 2026 döner, talepler açılmadıysa liste boştur', async () => {
    const { data } = await api.GET('/yonetim/odemeler');
    expect(data).toMatchObject({
      ay: EKIM,
      ay_kapanisi_durumu: 'acik',
      talepler_acik: false,
      odeme_talepleri: [],
      toplu_onay_yapabilir: false,
    });
  });

  it('eski ayların talepleri KDV ve stopaj ayrıntısıyla gelir', async () => {
    const { data } = await api.GET('/yonetim/odemeler', { params: { query: { ay: '2026-09' } } });
    expect(data?.talepler_acik).toBe(true);
    const fatura = data?.odeme_talepleri.find((t) => t.belge_turu === 'fatura');
    expect(fatura?.kdv_orani).toBe(0.2);
    expect(fatura?.kdv_tutari).toBeCloseTo((fatura?.kdv_haric_tutar ?? 0) * 0.2, 2);
    expect(fatura?.stopaj_tutari).toBe(0);
    expect(fatura?.odenecek_tutar).toBeCloseTo(
      (fatura?.kdv_haric_tutar ?? 0) + (fatura?.kdv_tutari ?? 0),
      2,
    );
    const bordro = data?.odeme_talepleri.find((t) => t.odeme_bicimi === 'bordro');
    expect(bordro?.belge_turu).toBe('bordro');
    expect(bordro?.kdv_tutari).toBe(0);
  });

  it('talepler açılınca ön kapanış farkı tutara yansır', async () => {
    const { data: kapanis } = await baslat();
    await ilerlet('kapat');
    await ilerlet('odeme_talebi_ac');
    const fark = kapanis?.farklar[0];
    const { data } = await api.GET('/yonetim/odemeler');
    const talep = data?.odeme_talepleri.find((t) => t.ortak_kodu === fark?.ortak_kodu);
    expect(talep?.kdv_haric_tutar).toBe(fark?.yeni_tutar);
    expect(data?.toplu_onay_yapabilir).toBe(true);
  });

  it('süzgeçler sunucuda uygulanır', async () => {
    await talepleriAc();
    const { data } = await api.GET('/yonetim/odemeler', {
      params: { query: { belge: 'geldi', durum: 'bekliyor' } },
    });
    expect(data?.talep_sayisi).toBeGreaterThan(0);
    expect(
      data?.odeme_talepleri.every((t) => t.belge_durumu === 'geldi' && t.durum === 'bekliyor'),
    ).toBe(true);
    const yanlis = await fetch('http://localhost/api/v1/yonetim/odemeler?durum=yok');
    expect(yanlis.status).toBe(400);
  });

  it('Sahip bekleyenleri toplu onaylar, ikinci onay 409 döner', async () => {
    await talepleriAc();
    const { data: liste } = await api.GET('/yonetim/odemeler');
    const nolar = (liste?.odeme_talepleri ?? [])
      .filter((t) => t.durum === 'bekliyor')
      .map((t) => t.no);
    const { data } = await api.PATCH('/yonetim/odemeler', { body: { nolar } });
    expect(data?.onaylanan_sayisi).toBe(nolar.length);
    expect(data?.onaylanan_toplam).toBeCloseTo(liste?.bekleyen_toplam ?? 0, 2);
    const { data: sonra } = await api.GET('/yonetim/odemeler');
    expect(sonra?.bekleyen_sayisi).toBe(0);
    expect(sonra?.toplu_onay_yapabilir).toBe(false);
    expect((await hataAl(api.PATCH('/yonetim/odemeler', { body: { nolar } }))).durum).toBe(409);
  });

  it('muhasebe toplu onay yapamaz', async () => {
    await talepleriAc();
    ornekRolSec('muhasebe');
    const { data } = await api.GET('/yonetim/odemeler');
    expect(data?.toplu_onay_yapabilir).toBe(false);
    const no = data?.odeme_talepleri[0]?.no ?? '';
    expect((await hataAl(api.PATCH('/yonetim/odemeler', { body: { nolar: [no] } }))).durum).toBe(
      403,
    );
  });
});

describe('vergi profilleri', () => {
  it('yasal biçim, KDV, stopaj ve belge türü sunucudan gelir', async () => {
    const { data } = await api.GET('/vergi/profiller');
    const fatura = data?.profiller.find((p) => p.kod === 'fatura');
    expect(fatura).toMatchObject({
      hukuki_bicim: 'Şirket',
      kdv_orani: 0.2,
      stopaj_orani: 0,
      belge_turu: 'fatura',
    });
    expect(fatura?.ortak_sayisi).toBeGreaterThan(0);
    const serbest = data?.profiller.find((p) => p.kod === 'serbest-meslek');
    expect(serbest?.stopaj_orani).toBeNull();
  });

  it('ortak vergi profillerini göremez', async () => {
    ornekRolSec('ortak');
    expect((await hataAl(api.GET('/vergi/profiller'))).durum).toBe(403);
  });
});
