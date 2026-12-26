/**
 * Kabul cümlesi: Kullanıcı her bildirim türünde e-postayı ve anlık bildirimi ayrı ayrı açar.
 * İki yol da kapalı başlar. Kaydedilemeyen seçim kaybolmaz.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useBildirimTercihleri } from './useBildirimTercihleri';

const YOL = '/crm/bildirimler';
const ciz = () => hookCiz(useBildirimTercihleri, 'ortak', YOL, YOL);
const acik = (m: ReturnType<typeof useBildirimTercihleri>) =>
  m.turler.flatMap((x) => [
    ...(x.eposta ? [`${x.tur}:eposta`] : []),
    ...(x.anlik ? [`${x.tur}:anlik`] : []),
  ]);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useBildirimTercihleri', () => {
  it('yedi türü verir, bütün yollar kapalı başlar', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.turler.map((x) => x.ad)).toEqual([
      'Hatırlatma',
      'Atama',
      'Teklif',
      'Dosya',
      'Destek',
      'Müşteri yanıtı',
      'Gitmeyen e-posta',
    ]);
    expect(acik(m)).toEqual([]);
    expect(m.degisti).toBe(false);
    expect(m.epostaCumlesi).toMatch(/^E-postalar \S+@\S+ adresine gider\.$/);
  });

  it('iki yolu ayrı kaydeder ve geri alınan işareti değişiklik saymaz', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.sec('atama', 'eposta', true));
    act(() => ilk.sec('teklif', 'anlik', true));
    act(() => ilk.sec('dosya', 'eposta', true));
    act(() => ilk.sec('dosya', 'eposta', false));
    const secili = await bekle(kayit, (x) => x.degisti);
    act(() => secili.kaydet());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(sonra.sonuc).toBe('Bildirim tercihlerinizi kaydettiniz.');
    expect(acik(sonra)).toEqual(['atama:eposta', 'teklif:anlik']);
    expect(sonra.degisti).toBe(false);
    expect(crmDeposu().denetim.at(-1)?.cumle).toMatch(/kendi bildirim tercihlerini değiştirdi\.$/);

    act(() => sonra.sec('atama', 'eposta', false));
    act(() => kayit.son?.kaydet());
    const kapali = await bekle(kayit, (x) => acik(x).length === 1 && !x.degisti);
    expect(acik(kapali)).toEqual(['teklif:anlik']);
  });

  it('anlık bildirim seçilince açık cihaz yoksa bunu söyler, cihaz açılınca susar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.cihazGerekli).toBe(false);
    act(() => ilk.sec('atama', 'eposta', true));
    expect(kayit.son?.cihazGerekli).toBe(false);
    act(() => kayit.son?.sec('atama', 'anlik', true));
    await bekle(kayit, (x) => x.cihazGerekli);
    await api.POST('/crm/anlik-bildirim/cihazlar', {
      body: {
        adres: 'https://web.push.apple.com/x',
        acik_anahtar: 'a',
        gizli: 'b',
        cihaz_adi: 'iPhone',
      },
    });
    const yeni = ciz();
    const m = await bekle(yeni, (x) => x.durum === 'hazir');
    act(() => m.sec('atama', 'anlik', true));
    await bekle(yeni, (x) => x.degisti);
    expect(yeni.son?.cihazGerekli).toBe(false);
  });

  it('kayıt reddedilirse nedenini söyler, işaret kalır ve ikinci deneme geçer', async () => {
    sunucu.use(
      http.put(
        '*/crm/bildirimler/tercihler',
        () => HttpResponse.json({ kod: 'surum-eski', mesaj: 'Bu kayıt değişti.' }, { status: 409 }),
        { once: true },
      ),
    );
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.sec('talep', 'eposta', true));
    act(() => kayit.son?.kaydet());
    const red = await bekle(kayit, (x) => x.hata !== null);
    expect(red.hata).toBe('Bu kayıt değişti.');
    expect(acik(red)).toEqual(['talep:eposta']);
    act(() => red.kaydet());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect([sonra.hata, acik(sonra)]).toEqual([null, ['talep:eposta']]);
  });
});
