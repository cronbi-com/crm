import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EylemSatiri, type Eylem } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';

const yerlesim = vi.hoisted(() => ({ deger: 'telefon' }));
vi.mock('@/uygulama/hooks/useYerlesim', () => ({ useYerlesim: () => yerlesim.deger }));
afterEach(() => {
  yerlesim.deger = 'telefon';
});

const eylemler: Eylem[] = [
  { kimlik: 'not', etiket: 'Not ekleyin', kisaEtiket: 'Not' },
  { kimlik: 'randevu', etiket: 'Randevu verin', kisaEtiket: 'Randevu' },
];
const bicim = (kap: HTMLElement) =>
  kap.querySelector('[data-katalog="eylem-satiri"]')?.getAttribute('data-bicim');

it('telefonda kaydın eylemleri karodur, tam ad ekran okuyucuda kalır', () => {
  const { container } = render(<EylemSatiri yer="kayit" eylemler={eylemler} />);
  expect(bicim(container)).toBe('karo');
  expect(screen.getByRole('button', { name: 'Randevu verin' })).toHaveTextContent('Randevu');
});

it('telefonda satırdaki düğmeler eşittir, masaüstünde yazısı kadardır', () => {
  const { container, rerender } = render(<EylemSatiri eylemler={eylemler} />);
  expect(bicim(container)).toBe('esit');
  yerlesim.deger = 'masaustu';
  rerender(<EylemSatiri eylemler={eylemler} />);
  expect(bicim(container)).toBe('dogal');
  expect(screen.getByRole('button', { name: 'Not ekleyin' })).toHaveTextContent('Not ekleyin');
});

it('uzun adlı düğme bütün satırı alır, eylem yoksa satır çizilmez', () => {
  const { container, rerender } = render(
    <EylemSatiri>
      <IkincilDugme>Görev ekleyin</IkincilDugme>
      <IkincilDugme>Randevu bağlantısını kopyalayın</IkincilDugme>
    </EylemSatiri>,
  );
  expect(container.querySelectorAll('[data-uzun]')).toHaveLength(1);
  rerender(<EylemSatiri>{null}</EylemSatiri>);
  expect(container).toBeEmptyDOMElement();
});

it('parça içinde gelen düğmeler tek tek sayılır, birbirine yapışmaz', () => {
  const { container } = render(
    <EylemSatiri>
      <>
        <IkincilDugme>Ürünü düzenleyin</IkincilDugme>
        <>
          <IkincilDugme>Ürünü kapatın</IkincilDugme>
        </>
      </>
    </EylemSatiri>,
  );
  const satir = container.querySelector('[data-katalog="eylem-satiri"]');
  expect(satir?.children).toHaveLength(2);
});
