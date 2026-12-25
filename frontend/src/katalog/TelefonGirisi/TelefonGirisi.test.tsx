import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  render(<Kap />);
  return {
    degisti,
    kullanici: userEvent.setup(),
    numara: screen.getByRole<HTMLInputElement>('textbox', { name: 'Telefon' }),
    ulke: screen.getByRole('combobox', { name: 'Ülke kodu' }),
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

  it('ülke aranır ve seçilir, numara korunur', async () => {
    const { degisti, kullanici, ulke } = kur('+90 555 123');
    await kullanici.click(ulke);
    await kullanici.type(ulke, 'alman');
    const almanya = document.querySelector('.ant-select-item-option');
    expect(almanya).toHaveTextContent('Almanya');
    expect(almanya).toHaveTextContent('+49');
    fireEvent.click(almanya as Element);
    expect(degisti).toHaveBeenLastCalledWith('+49 555 123');
    expect(screen.getAllByText('+49').length).toBeGreaterThan(0);
  });

  it('numara yokken seçilen ülke kalır', async () => {
    const { degisti, kullanici, numara, ulke } = kur();
    await kullanici.click(ulke);
    await kullanici.type(ulke, 'kanada');
    fireEvent.click(document.querySelector('.ant-select-item-option') as Element);
    expect(degisti).not.toHaveBeenCalled();
    await kullanici.type(numara, '4165550000');
    expect(degisti).toHaveBeenLastCalledWith('+1 4165550000');
    expect(document.querySelector('.ant-select-content, .ant-select-selector')).toHaveTextContent(
      '🇨🇦',
    );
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
