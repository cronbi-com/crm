/**
 * Kabul cümlesi: Ortak elindeki aday listesini CSV dosyasıyla ekler. Sunucu yeni, benzeri olan ve
 * hatalı satırı ayırır. Yalnız yeni adaylar eklenir.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useIceAktarma } from './useIceAktarma';

const ciz = () =>
  hookCiz(useIceAktarma, 'ortak', '/crm/adaylar/ice-aktar', '/crm/adaylar/ice-aktar');
const dosya = (metin: string) => new File([metin], 'adaylar.csv', { type: 'text/csv' });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useIceAktarma', () => {
  it('dosyayı denetletir, sonucu cümleyle söyler ve yeni adayları ekler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.aktarilabilir).toBe(false);
    await act(() =>
      ilk.dosyaSec(
        dosya(
          'Ad;Kurum;E-posta\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test\r\nAyşe Korkmaz;Korkmaz Züccaciye;aday01@ornek.test\r\n;Adsız;',
        ),
      ),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.dosyaCumlesi).toBe('"adaylar.csv" dosyasını seçtiniz.');
    expect(denetim.ozet).toEqual([
      '1 aday eklenecek.',
      '1 satırın benzeri var. Bu satırlar eklenmeyecek.',
      '1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.',
    ]);
    expect(denetim.satirlar.map((s) => s.durumAdi)).toEqual(['Eklenecek', 'Benzeri var', 'Hatalı']);
    expect(denetim.aktarilabilir).toBe(true);
    await act(() => denetim.iceAktar({ kaynak: 'fuar' }));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('1 adayı eklediniz. 2 satır eklenmedi.');
    expect(sonra.aktarilabilir).toBe(false);
  });

  it('başlığı olmayan dosyada sunucunun cümlesini verir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(dosya('İsim;Şirket\r\nA;B')));
    const hatali = await bekle(kayit, (m) => m.dosyaHatasi !== null);
    expect(hatali.dosyaHatasi).toBe('Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.');
    expect(hatali.satirlar).toEqual([]);
  });
});
