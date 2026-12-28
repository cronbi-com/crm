// @vitest-environment node
/**
 * Kabul cümlesi: Kullanıcı teklif için web bağlantısı oluşturur. Müşteri bağlantıyı oturum açmadan
 * açar ve yalnız teklif belgesini görür. İptal edilen ve süresi dolan bağlantı açılmaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { teklifIzi } from './crmEpostaGonderimleri';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const olustur = (kod: string) =>
  api.POST('/crm/teklifler/{kod}/baglanti', { params: { path: { kod } } });
const iptal = (kod: string) =>
  api.DELETE('/crm/teklifler/{kod}/baglanti', { params: { path: { kod } } });
const ac = (belirtec: string) =>
  api.GET('/teklif-baglantisi/{belirtec}', { params: { path: { belirtec } } });
const teklif = async (kod: string) =>
  (await api.GET('/crm/teklifler/{kod}', { params: { path: { kod } } })).data;

const GECERSIZ = [
  404,
  'baglanti-gecersiz',
  'Bu bağlantı çalışmıyor. Teklifi gönderen kişiden yeni bağlantı isteyin.',
];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: teklifin web bağlantısı', () => {
  it('bağlantı oluşturur, aynı bağlantıyı yeniden verir ve teklif kaydında gösterir', async () => {
    ornekRolSec('ortak');
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
    const ilk = await olustur('TKL-0001');
    expect(ilk.response.status).toBe(200);
    expect(ilk.data).toMatchObject({
      bitis_tarihi: '2026-11-30',
      cumle: 'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    });
    const belirtec = ilk.data?.belirtec ?? '';
    // Belirteç opaktır: en az 32 karakterdir ve adrese güvenle yazılır.
    expect(belirtec).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(ilk.data?.yol).toBe(`/teklif/${belirtec}`);
    expect(ilk.data?.adres).toBe(`http://localhost/teklif/${belirtec}`);
    // Adreste kişi, kurum ya da teklif kodu yoktur.
    expect(ilk.data?.adres).not.toMatch(/TKL|Ak[ıi]n|Selin|FRS/i);
    expect((await olustur('TKL-0001')).data?.belirtec).toBe(belirtec);
    expect((await teklif('TKL-0001'))?.baglanti?.belirtec).toBe(belirtec);
  });

  it('geçerlilik günü olmayan teklifin bağlantısı 30 gün çalışır', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await olustur('TKL-0002');
    expect(data).toMatchObject({
      bitis_tarihi: '2026-12-18',
      cumle: 'Bu bağlantı 18 Aralık 2026 Cuma gününe kadar çalışır. O gün de çalışır.',
    });
  });

  it('açık uç oturum istemez ve yalnız belgeyi, cümleyi ve onay bilgisini döner', async () => {
    ornekRolSec('ortak');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    oturumuKapat();
    expect((await hataAl(teklif('TKL-0001'))).durum).toBe(401);
    const { data } = await ac(belirtec);
    expect(Object.keys(data ?? {}).sort()).toEqual(['belge_html', 'cumle', 'onay']);
    expect(data?.cumle).toBe(
      'Bu bağlantı 30 Kasım 2026 Pazartesi gününe kadar çalışır. O gün de çalışır.',
    );
    expect(data?.belge_html).toContain('Akın Mobilya için hazırlandı.');
    expect(data?.belge_html).toContain('Teklif numarası: TKL-0001');
  });

  it('bilinmeyen, iptal edilen ve süresi dolan bağlantı aynı 404 yanıtını alır', async () => {
    ornekRolSec('ortak');
    const bilinmeyen = await hataAl(ac('Bilinmeyen-belirtec-0123456789abcdef'));
    expect([bilinmeyen.durum, bilinmeyen.kod, bilinmeyen.message]).toEqual(GECERSIZ);

    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    expect((await iptal('TKL-0001')).response.status).toBe(204);
    const iptalEdilen = await hataAl(ac(belirtec));
    expect([iptalEdilen.durum, iptalEdilen.kod, iptalEdilen.message]).toEqual(GECERSIZ);
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
    expect((await hataAl(iptal('TKL-0001'))).durum).toBe(404);

    // İptalden sonra yeni bağlantı başka belirteç taşır.
    const yeni = (await olustur('TKL-0001')).data?.belirtec ?? '';
    expect(yeni).not.toBe(belirtec);
    const kayit = crmDeposu().teklifBaglantilari.find((k) => k.belirtec === yeni);
    if (kayit) kayit.bitis_tarihi = '2026-11-17';
    const dolan = await hataAl(ac(yeni));
    expect([dolan.durum, dolan.kod, dolan.message]).toEqual(GECERSIZ);
    expect((await teklif('TKL-0001'))?.baglanti).toBeNull();
  });

  it('geçerlilik günü geçmiş teklif için bağlantı oluşturmaz', async () => {
    ornekRolSec('ortak');
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    if (kayit) kayit.gecerlilik_tarihi = '2026-11-10';
    const ret = await hataAl(olustur('TKL-0001'));
    expect([ret.durum, ret.kod, ret.message]).toEqual([
      409,
      'teklif-suresi-doldu',
      'Teklifin geçerlilik günü geçti. Teklifi kopyalayın ve kopyaya yeni bir gün yazın.',
    ]);
  });

  it('muhasebe bağlantı oluşturamaz, başka ortak teklifi göremez', async () => {
    ornekRolSec('muhasebe');
    const salt = await hataAl(olustur('TKL-0001'));
    expect([salt.durum, salt.kod]).toEqual([403, 'salt-okur']);
    expect((await hataAl(iptal('TKL-0001'))).durum).toBe(403);
    // TKL-0001 başka ortağın fırsatına bağlıdır. Ağ lideri bu teklifi göremez.
    ornekRolSec('ag-lideri');
    expect((await hataAl(olustur('TKL-0001'))).durum).toBe(404);
    expect((await hataAl(olustur('TKL-9999'))).durum).toBe(404);
  });

  it('teklif e-postası geçerli bağlantıyı taşır', async () => {
    ornekRolSec('ortak');
    const istek = {
      tur: 'teklif' as const,
      kayit_turu: 'firsat' as const,
      kayit_kodu: 'FRS-0001',
      teklif_kodu: 'TKL-0001',
      alanlar: {},
    };
    const once = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    expect(once?.duz_metin).not.toContain('Teklifi tarayıcınızda açın');
    const adres = (await olustur('TKL-0001')).data?.adres ?? '';
    const sonra = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    expect(sonra?.duz_metin).toContain(`Teklifi tarayıcınızda açın: ${adres}`);
    expect(sonra?.html).toContain(`href="${adres}"`);
  });

  it('e-posta giderken bağlantı oluşur, önizleme bağlantı oluşturmaz', async () => {
    ornekRolSec('ortak');
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    if (!kayit) throw new Error('TKL-0001 örnek veride yok');
    kayit.sunum = 'secenek';
    const istek = {
      tur: 'teklif' as const,
      kayit_turu: 'firsat' as const,
      kayit_kodu: 'FRS-0001',
      teklif_kodu: 'TKL-0001',
      alanlar: {},
    };
    const once = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    expect(crmDeposu().teklifBaglantilari).toHaveLength(0);
    expect(once?.html).toContain('Paketinizi seçin</span>');
    expect(once?.baglanti_notu).toBe('Müşterinin açacağı bağlantı e-posta giderken oluşur.');
    await api.POST('/crm/eposta/gonder', { body: { ...istek, kaynak_izi: once?.kaynak_izi } });
    const [baglanti] = crmDeposu().teklifBaglantilari;
    const giden = crmDeposu().eposta.gonderimler.at(-1)?.icerik;
    const satir = new RegExp(`Paketinizi seçin: \\S+${baglanti?.belirtec ?? 'yok'}/onay`, 'g');
    expect(giden?.match(satir)).toHaveLength(2);
    expect(giden).toContain('Paketinizi web sayfasında seçin.');
    // Müşteri belgedeki koşulları ve son günü onay yanıtında da okur.
    const acik = (await ac(baglanti?.belirtec ?? '')).data;
    expect(acik?.onay.kosullar[0]).toBe('Teklif 30 Kasım 2026 Pazartesi gününe kadar geçerlidir.');
    expect(acik?.onay.kosullar.length).toBeGreaterThan(1);
  });

  it('gönderim web sayfasını ekteki belgeyle eşitler, onaylanan belgeyi değiştirmez', async () => {
    ornekRolSec('ortak');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    const istek = {
      tur: 'teklif' as const,
      kayit_turu: 'firsat' as const,
      kayit_kodu: 'FRS-0001',
      teklif_kodu: 'TKL-0001',
      alanlar: {},
    };
    crmDeposu().eposta.alanlar.teklif_kosullari = 'Yeni ortak koşul.';
    expect((await ac(belirtec)).data?.onay.kosullar).not.toContain('Yeni ortak koşul.');
    await api.POST('/crm/eposta/gonder', { body: istek });
    const acik = (await ac(belirtec)).data;
    expect(acik?.onay.kosullar).toContain('Yeni ortak koşul.');
    await api.POST('/teklif-baglantisi/{belirtec}/onay', {
      params: { path: { belirtec } },
      body: { belge_surumu: acik?.onay.belge_surumu ?? '' },
    });
    crmDeposu().eposta.alanlar.teklif_kosullari = 'Onaydan sonraki koşul.';
    const sonra = (await api.POST('/crm/eposta/onizle', { body: istek })).data;
    // Belgenin sonuna onay sayfası eklenir. Saklanan belge değişmez.
    const [govde = '-'] = (acik?.belge_html ?? '').split('</body>');
    expect(sonra?.belge_html?.startsWith(govde)).toBe(true);
    expect(sonra?.belge_html).toContain('günü web sayfasından onayladı.');
    await api.POST('/crm/eposta/gonder', { body: istek });
    expect((await ac(belirtec)).data?.belge_html).toBe(acik?.belge_html);
  });

  it('fiyatı yazılmayan paket gönderilemez, paylaşılamaz ve müşteriye açılmaz', async () => {
    ornekRolSec('ortak');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    if (!kayit?.kalemler[0]) throw new Error('TKL-0001 örnek veride yok');
    kayit.kalemler[0].birim_fiyat = 0;
    const [saklanan] = crmDeposu().teklifBaglantilari;
    if (saklanan) saklanan.teklif_izi = teklifIzi('TKL-0001');
    // Tek toplamlı teklifte bilerek ücretsiz kalem serbesttir.
    expect((await ac(belirtec)).data?.onay.durum).toBe('bekliyor');
    kayit.sunum = 'secenek';
    const acilan = await hataAl(ac(belirtec));
    expect([acilan.durum, acilan.kod]).toEqual([409, 'teklif-hazir-degil']);
    kayit.durum = 'taslak';
    const istekler = [
      olustur('TKL-0001'),
      api.POST('/crm/eposta/onizle', {
        body: {
          tur: 'teklif',
          kayit_turu: 'firsat',
          kayit_kodu: 'FRS-0001',
          teklif_kodu: 'TKL-0001',
          alanlar: {},
        },
      }),
      api.GET('/crm/teklifler/{kod}/pdf', { params: { path: { kod: 'TKL-0001' } } }),
      api.PATCH('/crm/teklifler/{kod}', {
        params: { path: { kod: 'TKL-0001' } },
        body: { durum: 'gonderildi', surum: kayit.surum },
      }),
    ];
    for (const istek of istekler) {
      const h = await hataAl(istek);
      expect([h.durum, h.kod]).toEqual([409, 'fiyat-yok']);
    }
  });

  const ISTEK = {
    tur: 'teklif' as const,
    kayit_turu: 'firsat' as const,
    kayit_kodu: 'FRS-0001',
    teklif_kodu: 'TKL-0001',
    alanlar: {},
  };
  const kaydi = () => {
    const kayit = crmDeposu().teklifler.find((t) => t.kod === 'TKL-0001');
    if (!kayit) throw new Error('TKL-0001 örnek veride yok');
    return kayit;
  };

  it('belgesi teklifle uyuşmayan bağlantı açılmaz ve onay almaz', async () => {
    ornekRolSec('ortak');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    const once = (await ac(belirtec)).data;
    for (const kalem of kaydi().kalemler) kalem.miktar = 3;
    const onay = api.POST('/teklif-baglantisi/{belirtec}/onay', {
      params: { path: { belirtec } },
      body: { belge_surumu: once?.onay.belge_surumu ?? '' },
    });
    for (const istek of [ac(belirtec), onay]) {
      const h = await hataAl(istek);
      expect([h.durum, h.kod]).toEqual([409, 'teklif-hazir-degil']);
    }
    expect(kaydi().durum).toBe('gonderildi');
    // İzi olmayan eski bağlantı tek toplamlı teklifte bugünkü gibi çalışır.
    const [saklanan] = crmDeposu().teklifBaglantilari;
    delete saklanan?.teklif_izi;
    expect((await ac(belirtec)).data?.onay.durum).toBe('bekliyor');
    kaydi().sunum = 'secenek';
    expect((await hataAl(ac(belirtec))).durum).toBe(409);
  });

  it('elle kabul edilen teklifin belgesi sabitlenir', async () => {
    ornekRolSec('ortak');
    const once = (await api.POST('/crm/eposta/onizle', { body: ISTEK })).data?.belge_html ?? '';
    await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'kabul', surum: kaydi().surum },
    });
    crmDeposu().eposta.alanlar.teklif_kosullari = 'Kabulden sonraki koşul.';
    const sonra = (await api.POST('/crm/eposta/onizle', { body: ISTEK })).data?.belge_html ?? '';
    expect(sonra.startsWith(once.split('</body>')[0] ?? '-')).toBe(true);
    expect(sonra).toContain('Bu teklif 18 Kasım 2026 Çarşamba günü kabul edildi.');
    const belirtec = (await olustur('TKL-0001')).data?.belirtec ?? '';
    expect((await ac(belirtec)).data?.belge_html).not.toContain('Kabulden sonraki koşul.');
  });

  it('önizlemeden sonra ortak koşul değişirse yeni önizleme ister', async () => {
    ornekRolSec('ortak');
    const izi = (await api.POST('/crm/eposta/onizle', { body: ISTEK })).data?.kaynak_izi;
    crmDeposu().eposta.alanlar.teklif_kosullari = 'Araya giren koşul.';
    const h = await hataAl(api.POST('/crm/eposta/gonder', { body: { ...ISTEK, kaynak_izi: izi } }));
    expect(h.durum).toBe(409);
    expect(crmDeposu().teklifBaglantilari).toHaveLength(0);
  });

  it('süresi geçen paketli teklifte önizleme de engeli söyler, tek toplamlıda söz vermez', async () => {
    ornekRolSec('ortak');
    kaydi().gecerlilik_tarihi = '2026-11-10';
    const tek = (await api.POST('/crm/eposta/onizle', { body: ISTEK })).data;
    expect(tek?.baglanti_notu ?? null).toBeNull();
    kaydi().sunum = 'secenek';
    for (const istek of [
      api.POST('/crm/eposta/onizle', { body: ISTEK }),
      api.POST('/crm/eposta/gonder', { body: ISTEK }),
    ]) {
      const h = await hataAl(istek);
      expect([h.durum, h.kod]).toEqual([409, 'teklif-suresi-doldu']);
      expect(h.message).toContain('Teklifi kopyalayın ve kopyaya yeni bir gün yazın.');
    }
  });

  it('başlangıç listesi hafiftir, sınırlıdır ve yalnız görülen teklifleri arar', async () => {
    ornekRolSec('ortak');
    const iste = async (ara?: string) =>
      (await api.GET('/crm/teklif-baslangiclari', { params: { query: ara ? { ara } : {} } })).data;
    const liste = await iste();
    expect(liste?.teklifler.map((t) => t.kod)).toEqual(['TKL-0001']);
    expect(liste?.teklifler[0]).not.toHaveProperty('baglanti');
    expect(liste?.teklifler[0]).not.toHaveProperty('karar_gecmisi');
    expect((await iste('TKL-0002'))?.teklifler).toEqual([]);
    for (let i = 100; i < 125; i += 1) {
      crmDeposu().teklifler.push({ ...structuredClone(kaydi()), kod: `TKL-0${i}` });
    }
    const uzun = await iste();
    expect([uzun?.teklifler.length, uzun?.devami_var]).toEqual([20, true]);
    expect((await iste('TKL-0101'))?.teklifler).toHaveLength(1);
  });

  it('paketli teklifi sunum göndermeyen eski sayfa ezemez', async () => {
    ornekRolSec('ortak');
    Object.assign(kaydi(), { sunum: 'secenek', durum: 'taslak' });
    const { data } = await api.GET('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
    });
    const alanlar = { ...data?.form_degerleri };
    delete alanlar.sunum;
    const h = await hataAl(
      api.PUT('/crm/teklifler/{kod}', {
        params: { path: { kod: 'TKL-0001' } },
        body: { alanlar, surum: kaydi().surum },
      }),
    );
    expect([h.durum, h.kod]).toEqual([400, 'sunum-gerekli']);
    expect(kaydi().sunum).toBe('secenek');
  });
});
