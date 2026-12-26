/** Kabul cümlesi: Kullanıcı panonun sağında kaç sütun kaldığını okur ve düğmeyle sütunlara geçer. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { gizliSutunlar, PanoKaydirma } from './PanoKaydirma';

const GENISLIK = 300;
const ADET = 6;

afterEach(() => vi.restoreAllMocks());

it('yarım görünen sütunu da sayar, birkaç pikseli saymaz', () => {
  const sutunlar = Array.from({ length: ADET }, (_, i) => ({ sol: i * 300, genislik: 300 }));
  expect(gizliSutunlar({ kayma: 0, genislik: 1000 }, sutunlar)).toEqual({ sol: 0, sag: 3 });
  expect(gizliSutunlar({ kayma: 0, genislik: 1190 }, sutunlar)).toEqual({ sol: 0, sag: 2 });
  expect(gizliSutunlar({ kayma: 800, genislik: 1000 }, sutunlar)).toEqual({ sol: 3, sag: 0 });
});

function Deneme({ genislik }: { genislik: number }) {
  const kap = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={kap} data-testid="pano" data-genislik={genislik}>
        {Array.from({ length: ADET }, (_, i) => (
          <section key={i} data-sira={i} />
        ))}
      </div>
      <PanoKaydirma kap={kap} sutunSayisi={ADET} />
    </>
  );
}

function olculeriKur() {
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return Number(this.dataset.sira ?? 0) * GENISLIK;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(GENISLIK);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return Number((this as HTMLElement).dataset.genislik ?? 0);
  });
}

it('sağdaki sütun sayısını yazar ve düğme panoyu bir sütun kaydırır', async () => {
  olculeriKur();
  const { unmount } = render(<Deneme genislik={1200} />);
  const pano = screen.getByTestId('pano');
  pano.scrollBy = vi.fn((secenek?: ScrollToOptions | number) => {
    if (typeof secenek !== 'object') return;
    pano.scrollLeft += secenek.left ?? 0;
    fireEvent.scroll(pano);
  }) as typeof pano.scrollBy;
  const kullanici = userEvent.setup();
  const sag = await screen.findByRole('button', { name: 'Sağda 2 sütun daha var' });
  sag.focus();
  await kullanici.keyboard('{Enter}');
  expect(sag).toHaveAccessibleName('Sağda 1 sütun daha var');
  await kullanici.keyboard('{Enter}');
  // Son sütunda düğme kapanır ama odak kaybolmaz.
  expect(sag).toHaveAccessibleName('Sağda başka sütun yok');
  expect(sag).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Solda 2 sütun daha var' })).toBeEnabled();
  unmount();
  render(<Deneme genislik={2000} />);
  expect(screen.queryByRole('group')).toBeNull();
});
