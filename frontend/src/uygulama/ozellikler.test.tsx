import { screen } from '@testing-library/react';
import { Suspense, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import i18n from '@/uygulama/i18n';
import { ADRESLER, BULUNAMADI_KIMLIGI, OZELLIKLER } from '@/uygulama/adresler';
import { ozellikBileseni } from './ozellikYukleyici';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';

/** Eski "Özet" adresi bir sayfa çizmez. Dashboard'a yönlenir. */
const YONLENEN = 'yonetim-ozet';

/** Bu ayrıntı sayfaları telefonda kaydın kendisini gösterir. Soru cümlesini yazmaz. */
const SORUSUZ: readonly string[] = ['musteri', 'yonetim-ortak'];

const sayfalar = [
  ...ADRESLER.filter((a) => a.kimlik !== YONLENEN).map((a) => ({
    kimlik: a.kimlik,
    ozellik: a.ozellik,
  })),
  { kimlik: BULUNAMADI_KIMLIGI, ozellik: 'hata' as const },
];

/**
 * Sayfa kodu tembel yüklenir. Makine yüklüyken ilk yükleme 5 saniyeyi aşabilir.
 * Bekleme uçtan uca testlerdeki başlık beklemesiyle aynıdır.
 */
const SAYFA_YUKLEME_BEKLEMESI = 15_000;

describe('özellik yer tutucuları', () => {
  it('her özellik klasörünün bir sayfası vardır', () => {
    for (const ozellik of OZELLIKLER) {
      expect(ozellikBileseni(ozellik, 'telefon'), ozellik).toBeTruthy();
    }
  });

  it.each(sayfalar)('$kimlik başlığını ve sorusunu gösterir', async ({ kimlik, ozellik }) => {
    const baslik = i18n.t(`${ozellik}:rotalar.${kimlik}.baslik`);
    const soru = i18n.t(`${ozellik}:rotalar.${kimlik}.soru`);
    expect(i18n.exists(`${ozellik}:rotalar.${kimlik}.baslik`)).toBe(true);
    expect(i18n.exists(`${ozellik}:rotalar.${kimlik}.soru`)).toBe(true);
    const Sayfa = ozellikBileseni(ozellik, 'telefon');
    yonlendiriciIleCiz(
      createElement(Suspense, { fallback: null }, createElement(Sayfa, { adresKimligi: kimlik })),
      { oturum: ornekOturum() },
    );
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: baslik },
        { timeout: SAYFA_YUKLEME_BEKLEMESI },
      ),
    ).toBeInTheDocument();
    if (!SORUSUZ.includes(kimlik)) expect(await screen.findByText(soru)).toBeInTheDocument();
  });
});
