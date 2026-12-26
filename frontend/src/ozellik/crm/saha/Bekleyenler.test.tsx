/**
 * Kabul cümlesi: Kişi, gönderilemeyen kaydı silmeden önce neyin silineceğini okur ve onaylar.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  gitmeyenler,
  isDegistir,
  isEkle,
  musteriYaz,
  sahaDurumu,
  sahaSil,
  useSaha,
} from '@/baglanti/saha';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { Bekleyenler } from './Bekleyenler';

const HATA = { kod: 'alan-gecersiz', mesaj: 'Bilgiyi düzeltin.', durum: 400 };
const dugme = (ad: string) => screen.getByRole('button', { name: ad });

function Sayfa() {
  const saha = useSaha();
  return <Bekleyenler isler={gitmeyenler(saha)} musteriler={saha.musteriler} turler={[]} />;
}

function musteriKur() {
  const aday = isEkle('m1', {
    tur: 'aday',
    alanlar: { ad: 'Deniz Örnek' },
    mukerrer_onayi: false,
  });
  musteriYaz('m1', { tur: 'aday', kod: null, ad: 'Deniz Örnek' });
  isDegistir(aday, { durum: 'hata', hata: HATA });
  isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' });
  isEkle('m1', { tur: 'not', metin: 'Katalog istedi.' });
  isEkle('m1', {
    tur: 'randevu',
    randevu: { tur: 'ziyaret', tarih: '2026-12-29', saat: '10:00' },
  });
  // Başka müşterinin işi sayılmaz ve silinmez.
  isEkle('m2', { tur: 'not', metin: 'Yarın aranacak.' });
  musteriYaz('m2', { tur: 'aday', kod: null, ad: 'Ege Örnek' });
}

afterEach(sahaSil);

describe('gönderilemeyen kayıtlar', () => {
  it('müşteri silinmeden önce bağlı not ve randevu söylenir', async () => {
    const k = userEvent.setup();
    musteriKur();
    yonlendiriciIleCiz(<Sayfa />);
    await k.click(await screen.findByRole('button', { name: 'Silin' }));

    const soru = screen.getByRole('group', { name: 'Deniz Örnek silinsin mi?' });
    const liste = within(soru).getAllByRole('listitem');
    expect(liste.map((oge) => oge.textContent)).toEqual(['1 müşteri', '2 not', '1 randevu']);
    expect(sahaDurumu().isler).toHaveLength(5);
    // Yanlış dokunuş hiçbir şey silmez.
    expect(dugme('Silmeyin')).toHaveFocus();
    await k.click(dugme('Silmeyin'));
    expect(sahaDurumu().isler).toHaveLength(5);
    expect(dugme('Silin')).toHaveFocus();

    await k.click(dugme('Silin'));
    await k.click(dugme('Hepsini silin'));
    expect(sahaDurumu().isler.map((i) => i.musteri)).toEqual(['m2']);
  });

  it('tek kayıt silinirken müşterinin öteki kayıtları durur', async () => {
    const k = userEvent.setup();
    musteriYaz('m1', { tur: 'aday', kod: 'A-1', ad: 'Deniz Örnek' });
    isDegistir(isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' }), {
      durum: 'hata',
      hata: HATA,
    });
    isEkle('m1', { tur: 'not', metin: 'Katalog istedi.' });
    yonlendiriciIleCiz(<Sayfa />);
    await k.click(await screen.findByRole('button', { name: 'Silin' }));
    const soru = screen.getByRole('group', { name: 'Bu kayıt silinsin mi?' });
    expect(
      within(soru)
        .getAllByRole('listitem')
        .map((oge) => oge.textContent),
    ).toEqual(['1 not']);
    await k.click(dugme('Evet, silin'));
    expect(sahaDurumu().isler.map((i) => i.govde)).toEqual([
      { tur: 'not', metin: 'Katalog istedi.' },
    ]);
  });
});
