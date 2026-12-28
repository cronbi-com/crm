import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigProvider } from 'antd';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TelefonGirisi } from './TelefonGirisi';

function kur(ilk = '') {
  const degisti = vi.fn<(deger: string) => void>();
  function Kap() {
    const [deger, setDeger] = useState(ilk);
    return (
      <TelefonGirisi
        aria-label="Telefon"
        value={deger}
        onChange={(yeni) => {
          degisti(yeni);
          setDeger(yeni);
        }}
      />
    );
  }
  // Sahte tarayıcıda kapanış hareketi bitmez. Hareket kapalıyken pencere hemen kalkar.
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <Kap />
    </ConfigProvider>,
  );
  return {
    degisti,
    kullanici: userEvent.setup(),
    numara: screen.getByRole<HTMLInputElement>('textbox', { name: 'Telefon' }),
    ulke: screen.getByRole('button', { name: /^Ülkeyi değiştirin/ }),
  };
}

describe('TelefonGirisi', () => {
  it('Türkiye ile başlar, yazılan numaraya +90 ekler ve çıkınca biçimler', async () => {
    const { degisti, kullanici, numara } = kur();
    expect(screen.getByText('+90')).toBeInTheDocument();
    await kullanici.type(numara, '05551234567');
    expect(numara).toHaveValue('5551234567');
    await kullanici.tab();
    expect(numara).toHaveValue('555 123 45 67');
    expect(degisti).toHaveBeenLastCalledWith('+90 555 123 45 67');
  });

  it('numara silinince değer boş olur', async () => {
    const { degisti, kullanici, numara } = kur('+90 555 123 45 67');
    await kullanici.clear(numara);
    expect(degisti).toHaveBeenLastCalledWith('');
  });

  it('ülke düğmesi bayrağı ve kodu gösterir, seçili ülkeyi adıyla söyler', () => {
    const { ulke } = kur();
    expect(ulke).toHaveAccessibleName('Ülkeyi değiştirin: Türkiye, +90');
    expect(ulke).toHaveTextContent('🇹🇷');
    expect(ulke).toHaveTextContent('+90');
  });

  it('ülke pencerede aranır ve seçilir, numara korunur', async () => {
    const { degisti, kullanici, ulke } = kur('+90 555 123');
    await kullanici.click(ulke);
    const pencere = await screen.findByRole('dialog', { name: 'Ülkeyi seçin' });
    await kullanici.type(within(pencere).getByRole('combobox', { name: 'Ülke arayın' }), 'germany');
    const almanya = within(pencere).getByRole('option', { name: /Almanya/ });
    expect(almanya).toHaveTextContent('🇩🇪');
    expect(almanya).toHaveTextContent('+49');
    await kullanici.click(almanya);
    expect(degisti).toHaveBeenLastCalledWith('+49 555 123');
    expect(ulke).toHaveAccessibleName('Ülkeyi değiştirin: Almanya, +49');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('numara yokken Enter ilk sonucu seçer ve ülke kalır', async () => {
    const { degisti, kullanici, numara, ulke } = kur();
    await kullanici.click(ulke);
    await kullanici.type(
      await screen.findByRole('combobox', { name: 'Ülke arayın' }),
      'kanada{Enter}',
    );
    expect(degisti).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await kullanici.type(numara, '4165550000');
    expect(degisti).toHaveBeenLastCalledWith('+1 4165550000');
    expect(ulke).toHaveTextContent('🇨🇦');
  });

  it('ok tuşları seçenekler arasında gezer', async () => {
    const { kullanici, ulke } = kur();
    await kullanici.click(ulke);
    const arama = await screen.findByRole('combobox', { name: 'Ülke arayın' });
    await kullanici.type(arama, 'gine{ArrowDown}');
    const secenekler = screen.getAllByRole('option');
    expect(arama).toHaveAttribute('aria-activedescendant', secenekler[1]?.id);
    await kullanici.keyboard('{ArrowUp}{ArrowUp}');
    expect(arama).toHaveAttribute('aria-activedescendant', secenekler.at(-1)?.id);
  });

  it('hiçbir ülkeye uymayan yazıda Türkiye yine seçilebilir', async () => {
    const { kullanici, ulke } = kur('+49 30123456');
    await kullanici.click(ulke);
    await kullanici.type(
      await screen.findByRole('combobox', { name: 'Ülke arayın' }),
      'gibigegege',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Bu ada uyan ülke yok.');
    await kullanici.click(screen.getByRole('option', { name: /Türkiye/ }));
    expect(ulke).toHaveAccessibleName('Ülkeyi değiştirin: Türkiye, +90');
  });

  it('Türkiye dışındaki ülkede Türkiye numarası örnek gösterilmez', async () => {
    const { kullanici, numara, ulke } = kur();
    expect(numara).toHaveAttribute('placeholder', '555 000 00 00');
    await kullanici.click(ulke);
    await kullanici.type(
      await screen.findByRole('combobox', { name: 'Ülke arayın' }),
      'almanya{Enter}',
    );
    expect(numara).toHaveAttribute('placeholder', 'Numarayı yazın');
  });

  it('elle yazılan ülke kodu ülkeyi seçer', async () => {
    const { degisti, kullanici, numara } = kur();
    await kullanici.type(numara, '+4930123456');
    expect(numara).toHaveValue('30123456');
    expect(degisti).toHaveBeenLastCalledWith('+49 30123456');
  });

  it('00 ile tuş tuş yazılan ülke kodu ülkeyi seçer', async () => {
    const { degisti, kullanici, numara } = kur();
    await kullanici.type(numara, '004930123456');
    expect(numara).toHaveValue('30123456');
    expect(degisti).toHaveBeenLastCalledWith('+49 30123456');
  });

  it('tek başına 0 kayda yazılmaz ve çıkınca silinir', async () => {
    const { degisti, kullanici, numara } = kur();
    await kullanici.type(numara, '0');
    expect(numara).toHaveValue('0');
    await kullanici.tab();
    expect(numara).toHaveValue('');
    expect(degisti).not.toHaveBeenCalled();
  });

  it('850 ile başlayan kayıtlı numara çıkışta bozulmaz', async () => {
    const { degisti, kullanici, numara } = kur('+90 850 123 45 67');
    await kullanici.click(numara);
    await kullanici.tab();
    expect(numara).toHaveValue('850 123 45 67');
    expect(degisti).not.toHaveBeenCalled();
  });

  it('ülke kodu olmayan eski değer dokunmadan değişmez', async () => {
    const { degisti, kullanici, numara } = kur('0212 555 00 00');
    await kullanici.click(numara);
    await kullanici.tab();
    expect(degisti).not.toHaveBeenCalled();
  });
});
