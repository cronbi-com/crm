/** Kabul cümlesi: Klavye açılınca gönderme çubuğu klavyenin üstüne çıkar. Kapanınca yerine döner. */
import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useKlavyePayi } from './useKlavyePayi';

function Cubuk() {
  return <div ref={useKlavyePayi<HTMLDivElement>()} data-testid="cubuk" />;
}

afterEach(() => vi.unstubAllGlobals());

it('klavyenin boyunu çubuğa yazar, az yer kalırsa çubuk yapışmaz', () => {
  const alan = Object.assign(new EventTarget(), {
    height: window.innerHeight,
    offsetTop: 0,
    scale: 1,
  });
  vi.stubGlobal('visualViewport', alan);
  const cubuk = render(<Cubuk />).getByTestId('cubuk');
  const olc = (height: number) => {
    act(() => {
      alan.height = height;
      alan.dispatchEvent(new Event('resize'));
    });
    return [cubuk.style.getPropertyValue('--klavye-payi'), cubuk.dataset.gorunenAlan];
  };
  expect(olc(window.innerHeight - 300)).toEqual(['300px', undefined]);
  expect(olc(200)).toEqual([`${window.innerHeight - 200}px`, 'kisa']);
  expect(olc(window.innerHeight)).toEqual(['0px', undefined]);
});
