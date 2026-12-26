// @vitest-environment node
/**
 * Kabul cümlesi: Sırada bekleyen, gönderilen, teslim edilen ve gitmeyen e-posta ayrı yazar.
 * Yönetim yanlış teklif kararını gerekçeyle düzeltir. Örnek API ve backend aynı kuralı uygular.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const hataKodu = async (istek: Promise<unknown>) => {
  const sonuc = await istek.catch((e: unknown) => e);
  return sonuc instanceof ApiHatasi ? `${sonuc.durum} ${sonuc.kod}` : 'hata yok';
};
const yol = (kod: string) => ({ params: { path: { kod } } });
const oku = async (kod: string) => (await api.GET('/crm/eposta/gonderimler/{kod}', yol(kod))).data;
const yeniden = (kod: string) => api.POST('/crm/eposta/gonderimler/{kod}/yeniden-gonder', yol(kod));
const adayi = async () => (await api.GET('/crm/adaylar/{kod}', yol('ADY-0001'))).data;
const teklifi = async (kod: string) => (await api.GET('/crm/teklifler/{kod}', yol(kod))).data;
/** Örnek sunucuda zamanı ileri alır. */
const bekle = () => {
  for (const g of crmDeposu().eposta.gonderimler) if (g.an !== undefined) g.an -= 60_000;
};
const gonder = async () =>
  (
    await api.POST('/crm/eposta/gonder', {
      body: {
        tur: 'tanitim',
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0001',
        alanlar: { kitle: 'mali-musavir' },
      },
    })
  ).data?.kod ?? '';

describe('CRM örnek API: gönderimin gerçek sonucu', () => {
  it('sıradaki e-postayı gönderildi diye yazmaz, gidince aday ve geçmiş birlikte değişir', async () => {
    ornekRolSec('ortak');
    const kod = await gonder();
    expect(await oku(kod)).toMatchObject({ durum: 'kuyrukta', bekliyor: true, neden: null });
    let aday = await adayi();
    expect(aday?.aday.eposta_durumu).toBe('gonderilmedi');
    expect(aday?.hareketler[0]?.cumle).toBe('E-postanız gönderim sırasında bekliyor.');
    bekle();
    // Teslim bildirimi gelmeyen yolda "teslim edildi" denmez ve ekran beklemez.
    expect(await oku(kod)).toMatchObject({ durum: 'gonderildi', bekliyor: false });
    aday = await adayi();
    expect(aday?.aday.eposta_durumu).toBe('gonderildi');
    expect(aday?.hareketler[0]?.cumle).toBe('E-posta gönderdiniz.');
  });

  it('teslim bildirimi varsa teslim edildi yazar', async () => {
    ornekRolSec('ortak');
    crmDeposu().eposta.webhookAnahtariVar = true;
    const kod = await gonder();
    bekle();
    expect(await oku(kod)).toMatchObject({ durum: 'teslim', durum_adi: 'Teslim edildi' });
    expect((await adayi())?.hareketler[0]?.cumle).toBe(
      'E-posta gönderdiniz. E-posta müşteriye ulaştı.',
    );
  });

  it('geri dönen e-postanın nedenini yazar, yeniden gönderince ikinci gönderim açmaz', async () => {
    ornekRolSec('ortak');
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) aday.eposta = 'ulasmayan@ornek.test';
    const kod = await gonder();
    bekle();
    expect(await oku(kod)).toMatchObject({
      durum: 'hata',
      cumle: 'E-posta müşteriye ulaşmadı.',
      yeniden_gonderilebilir: true,
    });
    expect((await adayi())?.aday.eposta_durumu).toBe('ulasmadi');
    if (aday) aday.eposta = 'yeni@ornek.test';
    expect((await yeniden(kod)).data).toMatchObject({
      durum: 'kuyrukta',
      alici_adresi: 'yeni@ornek.test',
    });
    expect((await yeniden(kod)).data?.durum).toBe('kuyrukta');
    expect(crmDeposu().eposta.gonderimler).toHaveLength(1);
    bekle();
    expect((await oku(kod))?.durum).toBe('gonderildi');
    expect((await adayi())?.hareketler.filter((h) => h.gonderim)).toHaveLength(1);
    const satir = crmDeposu().eposta.gonderimler[0];
    if (satir) Object.assign(satir, { durum: 'hata', neden: 'belirsiz' });
    expect(await hataKodu(yeniden(kod))).toBe('409 yeniden-gonderilemez');
    ornekRolSec('muhasebe');
    expect(await hataKodu(yeniden(kod))).toMatch(/^403/);
    ornekRolSec('ag-lideri');
    expect(await hataKodu(oku(kod))).toMatch(/^404/);
  });

  it('destek yanıtının sonucunu akışta yazar, gitmeyeni bir kez yeniden gönderir', async () => {
    ornekRolSec('ortak');
    const talep = crmDeposu().talepler.find((t) => t.kod === 'TLP-0001');
    if (!talep) throw new Error('örnek talep yok');
    talep.musteri_eposta = 'ulasmayan@ornek.test';
    const akis = async () =>
      (await api.GET('/crm/destek/talepler/{kod}', yol('TLP-0001'))).data?.akis ?? [];
    const yazilan = (
      await api.POST('/crm/destek/talepler/{kod}/yanitlar', {
        ...yol('TLP-0001'),
        body: { tur: 'yanit', metin: 'Sorunu çözdük.' },
      })
    ).data;
    const satir = yazilan?.akis.find((m) => m.metin === 'Sorunu çözdük.');
    expect(satir?.gonderim).toMatchObject({ durum: 'kuyrukta', bekliyor: true });
    expect(yazilan?.akis.filter((m) => m.gonderim)).toHaveLength(1);
    const kod = satir?.gonderim?.kod ?? '';
    bekle();
    const gitmeyen = (await akis()).find((m) => m.gonderim)?.gonderim;
    expect(gitmeyen).toMatchObject({ durum: 'hata', yeniden_gonderilebilir: true });
    expect(gitmeyen?.sonraki_adim).toMatch(/^Müşteriyi arayın/);

    // Kapalı talebin yanıtı gitmez. Ekran önce talebi açmayı söyler.
    talep.durum = 'kapali';
    expect((await oku(kod))?.yeniden_gonderilebilir).toBe(false);
    expect(await hataKodu(yeniden(kod))).toBe('409 talep-kapali');
    talep.durum = 'yanitlandi';
    ornekRolSec('muhasebe');
    expect(await hataKodu(yeniden(kod))).toMatch(/^403/);
    ornekRolSec('ag-lideri');
    expect(await hataKodu(oku(kod))).toMatch(/^404/);
    expect(await hataKodu(yeniden(kod))).toMatch(/^404/);

    ornekRolSec('ortak');
    talep.musteri_eposta = 'yeni@ornek.test';
    const ikisi = await Promise.all([yeniden(kod), yeniden(kod)]);
    expect(ikisi.map((x) => x.data?.durum)).toEqual(['kuyrukta', 'kuyrukta']);
    expect(ikisi[0].data?.alici_adresi).toBe('yeni@ornek.test');
    const yazilanlar = crmDeposu().denetim.filter((d) =>
      d.cumle.includes('yeniden gönderim sırasına'),
    );
    expect(yazilanlar).toHaveLength(1);
    expect(crmDeposu().eposta.gonderimler).toHaveLength(1);
    bekle();
    expect((await akis()).find((m) => m.gonderim)?.gonderim?.durum).toBe('gonderildi');
  });

  it('yalnız bu e-postaya özel imzayı yazar, kayıtlı imzayı değiştirmez', async () => {
    const onizle = (metinler: Record<string, string>) =>
      api.POST('/crm/eposta/onizle', {
        body: {
          tur: 'tanitim',
          kayit_turu: 'aday',
          kayit_kodu: 'ADY-0001',
          alanlar: { kitle: 'mali-musavir' },
          metinler,
        },
      });
    const ozel = (await onizle({ 'imza:unvan': 'Yalnız Bugünkü Unvan' })).data;
    expect(ozel?.html).toContain('Yalnız Bugünkü Unvan');
    expect(ozel?.marka).toBe('Segika');
    expect((await onizle({})).data?.html).not.toContain('Yalnız Bugünkü Unvan');
    expect(await hataKodu(onizle({ 'imza:eposta': 'bozuk' }))).toMatch(/^400 /);
  });

  it('çalışan randevu bağlantısını adayın e-postasına ekler, iptal edileni eklemez', async () => {
    const onizle = async (tur: 'tanitim' | 'kisa') =>
      (
        await api.POST('/crm/eposta/onizle', {
          body: {
            tur,
            kayit_turu: 'aday',
            kayit_kodu: 'ADY-0001',
            alanlar: tur === 'kisa' ? {} : { kitle: 'mali-musavir' },
            randevu_baglantisi: true,
          },
        })
      ).data;
    const adres = (await api.POST('/crm/adaylar/{kod}/randevu-baglantisi', yol('ADY-0001'))).data
      ?.adres;
    for (const tur of ['tanitim', 'kisa'] as const) {
      const sonuc = await onizle(tur);
      expect(sonuc?.randevu_baglantisi).toBe(adres);
      expect(sonuc?.html).toContain(adres);
      expect(sonuc?.duz_metin).toContain(adres);
    }
    await api.DELETE('/crm/adaylar/{kod}/randevu-baglantisi', yol('ADY-0001'));
    const sonra = await onizle('kisa');
    expect(sonra?.randevu_baglantisi).toBeNull();
    expect(sonra?.html).not.toContain('/randevu/');
    const firsata = api.POST('/crm/eposta/onizle', {
      body: {
        tur: 'kisa',
        kayit_turu: 'firsat',
        kayit_kodu: 'FRS-0001',
        alanlar: {},
        randevu_baglantisi: true,
      },
    });
    expect(await hataKodu(firsata)).toBe('400 alan-gecersiz');
  });

  it('teklifi sonuç gelmeden gönderildi yapmaz ve değiştirmez', async () => {
    ornekRolSec('ortak');
    const alanlar = { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0001', miktar: 1 }] };
    const yeni = (await api.POST('/crm/teklifler', { body: { firsat_kodu: 'FRS-0001', alanlar } }))
      .data;
    const kod = yeni?.kod ?? '';
    await api.POST('/crm/eposta/gonder', {
      body: {
        tur: 'teklif',
        kayit_turu: 'firsat',
        kayit_kodu: 'FRS-0001',
        teklif_kodu: kod,
        alanlar: {},
      },
    });
    const suren = await teklifi(kod);
    expect(suren).toMatchObject({ durum: 'taslak', eposta_gonderimi: { durum: 'kuyrukta' } });
    const surum = suren?.surum ?? '';
    const duzenle = api.PUT('/crm/teklifler/{kod}', { ...yol(kod), body: { alanlar, surum } });
    expect(await hataKodu(duzenle)).toBe('409 gonderim-suruyor');
    bekle();
    expect(await teklifi(kod)).toMatchObject({
      durum: 'gonderildi',
      eposta_gonderimi: { durum: 'gonderildi' },
    });
  });
});

describe('CRM örnek API: teklif kararını düzeltme', () => {
  const karar = async (durum: 'kabul' | 'red') => {
    const t = await teklifi('TKL-0001');
    await api.PATCH('/crm/teklifler/{kod}', {
      ...yol('TKL-0001'),
      body: { durum, surum: t?.surum ?? '' },
    });
    return teklifi('TKL-0001');
  };
  const duzelt = async (
    gerekce = 'Yanlış düğmeye basıldı.',
    durum: 'gonderildi' | 'kabul' = 'gonderildi',
  ) => {
    const surum = (await teklifi('TKL-0001'))?.surum ?? '';
    return api.POST('/crm/teklifler/{kod}/karar-duzelt', {
      ...yol('TKL-0001'),
      body: { durum, gerekce, surum },
    });
  };

  it('ortak düzeltemez, yönetim gerekçeyle düzeltir, geçmiş kalır', async () => {
    ornekRolSec('ortak');
    expect((await karar('kabul'))?.karar_duzeltme).toMatchObject({ acik: false, secenekler: [] });
    expect(await hataKodu(duzelt())).toBe('403 yetki-yok');
    ornekRolSec('sahip');
    expect(await hataKodu(duzelt('  a '))).toBe('400 gerekce-gerekli');
    expect(await hataKodu(duzelt('Yanlış karar', 'kabul'))).toBe('400 durum-gecersiz');
    const t = (await duzelt()).data;
    expect(t).toMatchObject({ durum: 'gonderildi', karar_duzeltme: null });
    expect(t?.karar_gecmisi.map((k) => k.gerekce)).toEqual(['Yanlış düğmeye basıldı.', null]);
    expect(await hataKodu(duzelt())).toBe('409 karar-yok');
  });

  it('müşterinin kendi onayını ve kapanan fırsatın kararını düzeltmez', async () => {
    await karar('kabul');
    const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    if (firsat) firsat.asama = 'kazanildi';
    expect(await hataKodu(duzelt())).toBe('409 karar-duzeltilemez');
    if (firsat) firsat.asama = 'teklif';
    await api.POST('/crm/teklifler/{kod}/baglanti', yol('TKL-0001'));
    const baglanti = crmDeposu().teklifBaglantilari[0];
    if (baglanti) baglanti.onay_gunu = '2026-11-18';
    expect((await teklifi('TKL-0001'))?.karar_duzeltme?.cumle).toContain('kendisi onayladı');
    expect(await hataKodu(duzelt())).toBe('409 karar-duzeltilemez');
  });
});
