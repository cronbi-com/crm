/** Örnek API'nin durum grupları. Aynı kurallar backend'de `crm/test_aday_durumu.py` dosyasındadır. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api, ApiHatasi } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { adimlar, katalog } from './durumGruplari';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KOD = 'ADY-0001';

async function sec(
  grup: Sema<'CrmDurumGrubuKodu'>,
  durum: string,
  cevaplar: Sema<'CrmDurumCevaplari'> = {},
) {
  const surum = crmDeposu().adaylar.find((a) => a.kod === KOD)?.surum ?? '';
  const { data } = await api.POST('/crm/adaylar/{kod}/durum', {
    params: { path: { kod: KOD } },
    body: { grup, durum, cevaplar, surum },
  });
  if (!data) throw new Error('Yanıt boş.');
  return data;
}
const reddi = (istek: Promise<unknown>) =>
  istek.then(
    () => null,
    (h: unknown) => (h instanceof ApiHatasi ? [h.durum, h.kod] : h),
  );

describe('durum grupları', () => {
  it('Segika 29, iStoc 31 durum kullanır', () => {
    const sayi = (proje: string) =>
      katalog(proje).gruplar.reduce((n, g) => n + g.durumlar.length, 0);
    expect([sayi('segika'), sayi('istoc'), sayi('canli')]).toEqual([29, 31, 31]);
    expect(adimlar('segika')[2]?.ad).toBe('Demo');
  });

  it('açmayan müşteriye iş gününde görev açar, sonraki durum görevi kapatır', async () => {
    ornekRolSec('ortak');
    const acmadi = await sec('arama', 'acmadi');
    expect([acmadi.aday.adim, acmadi.aday.durum_adi]).toEqual(['arama', 'Açmadı']);
    const gorev = acmadi.gorevler.find((g) => g.baslik === 'Müşteriyi yeniden arayın.');
    expect(gorev?.durum).toBe('acik');
    const sonra = await sec('arama', 'gorusuldu');
    expect(sonra.gorevler.find((g) => g.kod === gorev?.kod)?.durum).toBe('tamamlandi');
    expect(sonra.aday.adim).toBe('ilgi');
  });

  it('eksik ve yersiz bilgiyi reddeder', async () => {
    ornekRolSec('ortak');
    expect(await reddi(sec('ilgi', 'istemiyor'))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(sec('arama', 'acmadi', { neden: 'fiyat' }))).toEqual([400, 'alan-gecersiz']);
    expect(await reddi(sec('eposta_durumu', 'gonderildi'))).toEqual([400, 'durum-gecersiz']);
  });

  it('aramayın diyen müşteriye tanıtım e-postası gitmez, kaydı yönetim açar', async () => {
    ornekRolSec('ortak');
    await sec('arama', 'aramayin');
    expect(await reddi(sec('arama', 'aranacak'))).toEqual([403, 'aramayin']);
    const eposta = api.POST('/crm/eposta/onizle', {
      body: { tur: 'tanitim', kayit_turu: 'aday', kayit_kodu: KOD, alanlar: { kitle: 'yonetim' } },
    });
    expect(await reddi(eposta)).toEqual([409, 'aramayin']);
    ornekRolSec('sahip');
    expect((await sec('arama', 'aranacak')).aday.adim).toBe('arama');
  });
});
