/**
 * Kabul cümlesi: Kullanıcı anlık bildirimi bu cihazda açar, dener ve kapatır. Açamıyorsa nedenini okur.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cihaziBirak, useCihazEsitleme, type AnlikTarayici } from '@/baglanti/anlikBildirim';
import { cihazKodu, IzinVerilmedi } from '@/baglanti/anlikBildirim/tarayici';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useAnlikBildirim } from './useAnlikBildirim';

const YOL = '/crm/bildirimler';
const ADRES = 'https://web.push.apple.com/QGornek';
const BILGI = { adres: ADRES, acik_anahtar: 'a', gizli: 'b', cihaz_adi: 'iPhone, Safari' };

/** Bir tarayıcının taklidi. `ac` çağrılınca abonelik oluşur. */
function sahteTarayici(degisen: Partial<AnlikTarayici> = {}, acik = false) {
  let abone = acik;
  return {
    destek: () => 'var' as const,
    engelli: () => false,
    kod: vi.fn(async () => (abone ? cihazKodu(ADRES) : null)),
    ac: vi.fn(async () => {
      abone = true;
      return BILGI;
    }),
    yenile: vi.fn(async () => (abone ? BILGI : null)),
    kapat: vi.fn(async () => {
      abone = false;
    }),
    ...degisen,
  } satisfies AnlikTarayici;
}
const ciz = (tarayici: AnlikTarayici) =>
  hookCiz(() => useAnlikBildirim(tarayici), 'ortak', YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useAnlikBildirim', () => {
  it('bu cihazda açar, dener ve kapatır', async () => {
    const tarayici = sahteTarayici();
    const s = ciz(tarayici);
    const once = await bekle(s, (x) => x.durum === 'hazir' && !x.bekliyor);
    expect(once.acik).toBe(false);
    expect(tarayici.ac).not.toHaveBeenCalled();
    act(() => once.ac());
    const acik = await bekle(s, (x) => x.acik && !x.bekliyor);
    expect(acik.sonuc).toBe('Bu cihazda anlık bildirimi açtınız.');
    // Cihaz açıktır ama hiçbir tür seçili değildir. Ekran bunu söyler.
    await bekle(s, (x) => x.turSecilmedi);
    expect(tarayici.ac).toHaveBeenCalledWith(expect.stringMatching(/^B/), '/crm');
    act(() => {
      acik.dene();
    });
    await bekle(s, (x) => x.sonuc?.startsWith('Örnek veri açık.') === true);
    act(() => {
      acik.kapat();
    });
    const kapali = await bekle(s, (x) => !x.acik && !x.bekliyor);
    expect(kapali.sonuc).toBe('Cihazda anlık bildirimi kapattınız.');
    expect(tarayici.kapat).toHaveBeenCalledOnce();
  });

  it('izin verilmezse ve site engelliyse nedenini söyler', async () => {
    let engel = false;
    const s = ciz(
      sahteTarayici({
        engelli: () => engel,
        ac: async () => {
          engel = true;
          throw new IzinVerilmedi();
        },
      }),
    );
    const once = await bekle(s, (x) => x.durum === 'hazir' && !x.bekliyor);
    act(() => once.ac());
    const sonra = await bekle(s, (x) => x.hata !== null);
    expect(sonra.hata).toBe('Tarayıcıda izin vermediniz. Bildirim açılmadı.');
    expect([sonra.engelli, sonra.acik]).toEqual([true, false]);
  });

  it('öteki cihazı listeden kaldırır, bu cihaza dokunmaz', async () => {
    const tarayici = sahteTarayici({}, true);
    const s = ciz(tarayici);
    await bekle(s, (x) => x.durum === 'hazir' && !x.bekliyor);
    await api.POST('/crm/anlik-bildirim/cihazlar', { body: BILGI });
    await api.POST('/crm/anlik-bildirim/cihazlar', {
      body: { ...BILGI, adres: 'https://fcm.googleapis.com/fcm/send/x', cihaz_adi: 'Mac, Chrome' },
    });
    act(() => s.son?.tekrarDene());
    const iki = await bekle(s, (x) => x.acik && x.otekiler.length === 1);
    expect(iki.otekiler[0]?.ad).toBe('Mac, Chrome');
    act(() => iki.kaldir(iki.otekiler[0]?.kod ?? ''));
    const bir = await bekle(s, (x) => x.otekiler.length === 0 && !x.bekliyor);
    expect(bir.acik).toBe(true);
    expect(tarayici.kapat).not.toHaveBeenCalled();
  });
});

describe('cihazın oturumla eşitlenmesi', () => {
  it('çıkışta cihaz bırakılır, yeniden girince kendiliğinden geri gelir', async () => {
    const tarayici = sahteTarayici({}, true);
    hookCiz(() => useCihazEsitleme(tarayici), 'ortak', YOL, YOL);
    await vi.waitFor(() => expect(crmDeposu().anlikCihazlar.size).toBe(1));
    await cihaziBirak(tarayici);
    expect(crmDeposu().anlikCihazlar.size).toBe(0);
    expect(await tarayici.kod()).not.toBeNull();
  });

  it('bildirimi açmamış tarayıcı hiç istek göndermez ve çıkış beklemez', async () => {
    const tarayici = sahteTarayici();
    hookCiz(() => useCihazEsitleme(tarayici), 'ortak', YOL, YOL);
    await vi.waitFor(() => expect(tarayici.kod).toHaveBeenCalled());
    await cihaziBirak(tarayici);
    expect(tarayici.yenile).not.toHaveBeenCalled();
    expect(crmDeposu().anlikCihazlar.size).toBe(0);
  });
});
