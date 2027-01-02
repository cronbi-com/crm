/**
 * Kabul cümlesi: Kilitli adımı neyin açacağı ekranda yazar. Durumun adı katalogdan gelir.
 * "Aramayın" diyen ve fırsata dönüşen adayda da kilidin nedeni yazar. Kilit yoksa cümle yoktur.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { grupBilgisi, type EskiDurum, type Gruplar } from '@/baglanti/api/mock/durumGruplari';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Aday } from '../sorgular';
import { bekle, hookCiz } from '../test/hookCiz';
import { useDurumSecici } from './useDurumSecici';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function kilit(
  durum: EskiDurum,
  gruplar: Partial<Gruplar>,
  { personel = true, proje = 'istoc' as const } = {},
) {
  const kayit = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
  const aday = { ...kayit, durum, ...grupBilgisi(proje, durum, gruplar) } as unknown as Aday;
  const cizim = hookCiz(() => useDurumSecici(aday, personel), 'ortak', '/', '/');
  return (await bekle(cizim, (m) => m.hazir)).kilit;
}

const ILGI = 'Siz Arama aşamasında “Görüşüldü” durumunu kaydedince İlgi aşaması açılır.';
const KURULUM = 'Siz İlgi aşamasında “İlgileniyor” durumunu kaydedince Kurulum aşaması açılır.';
const ABONELIK = 'Siz Kurulum aşamasında “Yayında” durumunu kaydedince Abonelik aşaması açılır.';
const ARANMAZ = 'Müşteri aranmak istemiyor.';

describe('kilitli adımların açıklaması', () => {
  it.each([
    ['yeni', { arama: 'aranacak' }, { giris: null, adimlar: [ILGI, KURULUM, ABONELIK] }],
    [
      'gorusuluyor',
      { arama: 'gorusuldu', ilgi: 'anlatilmadi' },
      { giris: null, adimlar: [KURULUM, ABONELIK] },
    ],
    [
      'uygun',
      { arama: 'gorusuldu', ilgi: 'ilgileniyor', tanisma: 'planlanacak' },
      { giris: null, adimlar: [ABONELIK] },
    ],
    // Son adım da açıktır. Açılacak adım kalmaz.
    ['uygun', { arama: 'gorusuldu', ilgi: 'ilgileniyor', abonelik: 'denemede' }, null],
    ['kayip', { arama: 'aramayin' }, { giris: ARANMAZ, adimlar: [ILGI, KURULUM, ABONELIK] }],
    // Kayıtta ilgi durur. "Görüşüldü" iki adımı birden açar.
    [
      'kayip',
      { arama: 'aramayin', ilgi: 'ilgileniyor' },
      {
        giris: ARANMAZ,
        adimlar: [
          ILGI,
          'Siz Arama aşamasında “Görüşüldü” durumunu kaydedince Kurulum aşaması açılır.',
          ABONELIK,
        ],
      },
    ],
    [
      'donustu',
      { arama: 'gorusuldu', ilgi: 'ilgileniyor' },
      {
        giris: 'Bu aday fırsata dönüştü. Satışı fırsatın sayfasından sürdürün.',
        adimlar: ['İlgi aşaması yeniden açılmaz.', 'Kurulum aşaması yeniden açılmaz.'],
      },
    ],
    [
      'donustu',
      { arama: 'aramayin' },
      {
        giris: 'Müşteri aranmak istemiyor. Bu aday fırsata dönüştü.',
        adimlar: [
          'İlgi aşaması yeniden açılmaz.',
          'Kurulum aşaması yeniden açılmaz.',
          'Siz Arama aşamasında “Aramayın” dışında bir durum kaydedince Abonelik aşaması açılır.',
        ],
      },
    ],
  ] as const)('%s %o', async (durum, gruplar, beklenen) => {
    expect(await kilit(durum, gruplar)).toEqual(beklenen);
  });

  it('yazan her koşul örnek API kuralında adımı gerçekten açar', () => {
    const ilk = grupBilgisi('istoc', 'kayip', { arama: 'aramayin' });
    const adim = (g: Partial<Gruplar>) => grupBilgisi('istoc', 'uygun', g).adim;
    expect(ilk.adim).toBe('kapali');
    expect(grupBilgisi('istoc', 'yeni', { arama: 'acmadi' }).adim).toBe('arama');
    expect(grupBilgisi('istoc', 'gorusuluyor', { arama: 'gorusuldu' }).adim).toBe('ilgi');
    expect(adim({ arama: 'gorusuldu', ilgi: 'ilgileniyor' })).toBe('tanisma');
    expect(adim({ arama: 'gorusuldu', ilgi: 'ilgileniyor', tanisma: 'yayinda' })).toBe('abonelik');
  });

  it('kaydı açamayan ortağa kimin açacağını yazar', async () => {
    expect(await kilit('kayip', { arama: 'aramayin' }, { personel: false })).toEqual({
      giris: 'Müşteri aranmak istemiyor. Kaydı yalnız yönetim yeniden açar.',
      adimlar: [],
    });
  });
});
