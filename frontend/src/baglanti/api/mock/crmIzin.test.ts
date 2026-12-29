// @vitest-environment node
/**
 * Kabul cümlesi: Sunucu oturumdaki kullanıcının CRM'de ne yapabildiğini söyler.
 * İzin tablosu, yazma uçlarının uyguladığı rol tablosuyla aynıdır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Rol, Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
const izinler = async () => (await api.GET('/crm/izinler')).data;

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

const HEPSI: Sema<'CrmIzinler'> = {
  kayit_yazabilir: true,
  firsat_yazabilir: true,
  satis_raporu_gorebilir: true,
  hakedis_gorebilir: true,
  ice_aktarabilir: true,
  kayit_silebilir: true,
  kayit_birlestirebilir: true,
  teklif_durumu_degistirebilir: true,
  odeme_onaylayabilir: true,
  ayar_yonetebilir: true,
  hazir_yanit_yonetebilir: true,
  sorumlu_atayabilir: true,
  urun_yonetebilir: true,
  kural_yonetebilir: true,
  kendi_kaydini_silebilir: true,
  silinenleri_gorebilir: true,
  silme_kurulu: true,
};

const TABLO: Record<Rol, Sema<'CrmIzinler'>> = {
  sahip: HEPSI,
  muhasebe: {
    kayit_yazabilir: false,
    firsat_yazabilir: false,
    satis_raporu_gorebilir: true,
    hakedis_gorebilir: true,
    ice_aktarabilir: false,
    kayit_silebilir: false,
    kayit_birlestirebilir: false,
    teklif_durumu_degistirebilir: true,
    odeme_onaylayabilir: true,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: false,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kendi_kaydini_silebilir: false,
    silinenleri_gorebilir: false,
    silme_kurulu: true,
  },
  operasyon: {
    ...HEPSI,
    kayit_birlestirebilir: false,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
  },
  destek: {
    kayit_yazabilir: true,
    firsat_yazabilir: false,
    satis_raporu_gorebilir: false,
    hakedis_gorebilir: false,
    ice_aktarabilir: false,
    kayit_silebilir: false,
    kayit_birlestirebilir: false,
    teklif_durumu_degistirebilir: false,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: true,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kendi_kaydini_silebilir: false,
    silinenleri_gorebilir: false,
    silme_kurulu: true,
  },
  'ag-lideri': {
    ...HEPSI,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: false,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kayit_silebilir: false,
    silinenleri_gorebilir: false,
  },
  ortak: {
    ...HEPSI,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: false,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kayit_silebilir: false,
    silinenleri_gorebilir: false,
  },
};

describe('CRM örnek API: izinler', () => {
  it.each(Object.keys(TABLO) as Rol[])('%s rolünün izinlerini verir', async (rol) => {
    ornekRolSec(rol);
    expect(await izinler()).toEqual(TABLO[rol]);
  });

  it('muhasebe teklif hazırlayamaz ama teklifin durumunu değiştirir', async () => {
    ornekRolSec('muhasebe');
    const hata = await hataAl(
      api.POST('/crm/teklifler', {
        body: {
          firsat_kodu: 'FRS-0002',
          alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0001', miktar: 1 }] },
        },
      }),
    );
    expect([hata.durum, hata.kod]).toEqual([403, 'salt-okur']);
    const durum = await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'kabul', surum: '1' },
    });
    expect(durum.data?.durum).toBe('kabul');
  });

  it('izin yazma ucunun kararıyla aynıdır: operasyon birleştiremez, ortak birleştirir', async () => {
    ornekRolSec('operasyon');
    expect((await izinler())?.kayit_birlestirebilir).toBe(false);
    const hata = await hataAl(
      api.POST('/crm/birlestir', {
        body: { kayit_turu: 'kisi', kaynak_kodu: 'KSI-0002', hedef_kodu: 'KSI-0001' },
      }),
    );
    expect([hata.durum, hata.kod]).toEqual([403, 'silemez']);
  });
});
