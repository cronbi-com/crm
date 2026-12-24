import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MarkaliSecim } from './MarkaliSecim';

const secenekler = [
  { value: '2026-11', label: 'Kasım 2026' },
  { value: '2026-10', label: 'Ekim 2026' },
];

describe('MarkaliSecim', () => {
  it('görünür etiketi seçim kutusuna bağlar', () => {
    render(<MarkaliSecim etiket="Ay seçin" options={secenekler} />);
    expect(screen.getByText('Ay seçin')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Ay seçin' })).toBeInTheDocument();
  });

  it('kısa etiket kutunun içinde yazar, tam etiketi ekran okuyucu okur', () => {
    render(
      <MarkaliSecim
        etiket="Adayın durumu"
        kisaEtiket="Durum"
        value="a"
        options={[{ value: 'a', label: 'Hepsi' }]}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Adayın durumu' })).toBeInTheDocument();
    expect(screen.getByText('Durum:')).toHaveAttribute('aria-hidden', 'true');
  });

  it('kısa etiket tam etikette geçmiyorsa kutunun adına eklenir', () => {
    render(
      <MarkaliSecim
        etiket="Adayları nasıl görmek istiyorsunuz?"
        kisaEtiket="Görünüm"
        value="a"
        options={[{ value: 'a', label: 'Liste' }]}
      />,
    );
    expect(
      screen.getByRole('combobox', { name: 'Görünüm: Adayları nasıl görmek istiyorsunuz?' }),
    ).toBeInTheDocument();
  });

  it('işletim sisteminin seçim kutusunu kullanmaz', () => {
    const { container } = render(<MarkaliSecim etiket="Ay seçin" options={secenekler} />);
    expect(container.querySelector('select')).toBeNull();
  });

  it('klavyeyle açılır ve seçim onChange çağırır', async () => {
    const kullanici = userEvent.setup();
    const degisti = vi.fn();
    render(<MarkaliSecim etiket="Ay seçin" options={secenekler} onChange={degisti} />);
    await kullanici.tab();
    expect(screen.getByRole('combobox', { name: 'Ay seçin' })).toHaveFocus();
    await kullanici.keyboard('{ArrowDown}');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    // rc-select liste içinde `which` kodunu okur. jsdom bu kodu userEvent ile 0 verir.
    // Bu yüzden liste gezintisi gerçek tuş kodlarıyla gönderilir.
    const kutu = screen.getByRole('combobox', { name: 'Ay seçin' });
    fireEvent.keyDown(kutu, { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40 });
    fireEvent.keyDown(kutu, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 });
    expect(degisti).toHaveBeenCalled();
    expect(degisti.mock.calls[0]?.[0]).toBe('2026-10');
  });

  it('Enter tuşu da listeyi açar', async () => {
    const kullanici = userEvent.setup();
    render(<MarkaliSecim etiket="Ay seçin" options={secenekler} />);
    await kullanici.tab();
    await kullanici.keyboard('{Enter}');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
  });

  it('açılan liste etiketin adını taşır', async () => {
    render(<MarkaliSecim etiket="Ay seçin" options={secenekler} open />);
    expect(await screen.findByRole('listbox', { name: 'Ay seçin' })).toBeInTheDocument();
    expect(screen.queryAllByRole('listbox').every((l) => l.hasAttribute('aria-labelledby'))).toBe(
      true,
    );
  });
});
