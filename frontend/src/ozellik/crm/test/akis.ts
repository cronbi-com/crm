import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

const UZUN = { timeout: 15_000 };

/** Aday ve fırsat sayfasının adımları. */
export type AkisAdi = 'Arayın' | 'Sonuç' | 'Not' | 'Sonrası' | 'Görüşün' | 'Teklif' | 'Aşama';

/** Açık adımın başlığı. */
export const adimBasligi = (ad: string) =>
  screen.findByRole('heading', { level: 2, name: ad }, UZUN);

/** Adım çubuğundan bir adıma gider. */
export async function adimaGit(ad: AkisAdi): Promise<void> {
  const cubuk = await screen.findByRole('list', { name: /^(Görüşmenin|Fırsatın) adımları$/ }, UZUN);
  const dugme = [...cubuk.querySelectorAll('button')].find((x) => x.textContent?.includes(ad));
  if (!dugme) throw new Error(`Adım yok: ${ad}`);
  await userEvent.click(dugme);
  await waitFor(() => expect(dugme).toHaveAttribute('aria-current', 'step'), UZUN);
}

/** "Gerekirse bakın" altındaki satırın düğmesi. */
export const kaynakDugmesi = (ad: string): Promise<HTMLElement> =>
  waitFor(() => {
    const dugme = screen
      .getAllByRole('button', { name: (tam) => tam.startsWith(ad) })
      .find((x) => x.closest('[data-kaynak] h3'));
    if (!dugme) throw new Error(`Kaynak yok: ${ad}`);
    return dugme;
  }, UZUN);

/** Kaynak satırını açar. */
export async function kaynagiAc(ad: string): Promise<void> {
  const dugme = await kaynakDugmesi(ad);
  if (dugme.getAttribute('aria-expanded') === 'false') await userEvent.click(dugme);
}

/** Açılan satırın tamamı. İçerik bu öğenin içinde aranır. */
export async function kaynakSatiri(ad: string): Promise<HTMLElement> {
  await kaynagiAc(ad);
  const satir = (await kaynakDugmesi(ad)).closest<HTMLElement>('[data-kaynak]');
  if (!satir) throw new Error(`Kaynak yok: ${ad}`);
  return satir;
}
