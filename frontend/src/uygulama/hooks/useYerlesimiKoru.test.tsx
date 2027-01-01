/**
 * Kabul cümlesi: İki pencere açıkken birinin kapanması ötekinin yerleşimini değiştirmez.
 * Son pencere kapanınca ekran genişliği yeniden izlenir.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { genislikAyarla, matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { Kabuk } from '@/uygulama/kabuk/Kabuk';
import { useYerlesim, useYerlesimiKoru } from './useYerlesim';

function Pencere({ acik }: { acik: boolean }) {
  useYerlesimiKoru(acik);
  return null;
}

function Sayfa() {
  const [acik, setAcik] = useState({ a: true, b: true });
  return (
    <>
      <output>{useYerlesim()}</output>
      <button onClick={() => setAcik({ ...acik, a: false })}>ilk pencereyi kapat</button>
      <button onClick={() => setAcik({ ...acik, b: false })}>ikinci pencereyi kapat</button>
      <Pencere acik={acik.a} />
      <Pencere acik={acik.b} />
    </>
  );
}

describe('useYerlesimiKoru', () => {
  it.each([
    { sira: ['ilk pencereyi kapat', 'ikinci pencereyi kapat'] },
    { sira: ['ikinci pencereyi kapat', 'ilk pencereyi kapat'] },
  ])('$sira.0: öteki pencere yerleşimini korur', async ({ sira: [once = '', sonra = ''] }) => {
    matchMediaKur(1024);
    yonlendiriciIleCiz(
      <Kabuk>
        <Sayfa />
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    expect(await screen.findByText('masaustu')).toBeInTheDocument();
    act(() => genislikAyarla(1023));
    expect(screen.getByText('masaustu')).toBeInTheDocument();
    fireEvent.click(screen.getByText(once));
    expect(screen.getByText('masaustu')).toBeInTheDocument();
    fireEvent.click(screen.getByText(sonra));
    expect(await screen.findByText('telefon')).toBeInTheDocument();
  });
});
