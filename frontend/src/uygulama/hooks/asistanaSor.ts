/**
 * Asistanı bir nesneyle açma kancası.
 *
 * Ekranlar asistan özelliğinin içini içe aktarmaz. Bunun yerine pencerede bir olay yayınlanır.
 * Asistan bu olayı dinleyebilir. Dinlerse olayı `preventDefault()` ile işaretler.
 * Şimdilik asistan bu olayı dinlemiyor. O zaman var olan açma yolu kullanılır:
 * masaüstünde Ctrl+K kısayolu, telefonda "Asistan" sayfası.
 */
import { useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useYerlesim } from './useYerlesim';

/** Pencerede yayınlanan olayın adı. Asistan bu adı dinler. */
export const ASISTANA_SOR_OLAYI = 'sp:asistana-sor';

export interface AsistanaSorAyrintisi {
  /** Sorulan nesne. Sunucu kapsamı ve yetkiyi yeniden denetler. */
  nesne: { tur: string; kimlik: string };
  /** Nesnenin yalın adı, örneğin "Kasım 2026 hakedişi". */
  konu: string;
  /** Asistana önerilen ilk soru. */
  soru: string;
}

/**
 * Olayı yayınlar. Bir dinleyici olayı işlediyse `true` döner.
 * Tutar ya da gizli alan olaya konmaz. Yalnız nesnenin türü ve kimliği gider.
 */
export function asistanaSorOlayiYayinla(ayrinti: AsistanaSorAyrintisi): boolean {
  if (typeof window === 'undefined') return false;
  const olay = new CustomEvent<AsistanaSorAyrintisi>(ASISTANA_SOR_OLAYI, {
    detail: ayrinti,
    cancelable: true,
  });
  return !window.dispatchEvent(olay);
}

/** Var olan masaüstü kısayolunu (Ctrl+K) tetikler. Asistan çekmecesi açılır. */
function kisayolTetikle(): void {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
  );
}

/**
 * Asistanı verilen nesneyle açan işlevi döner.
 * Asistan olayı işlemezse masaüstünde çekmece, telefonda "Asistan" sayfası açılır.
 */
export function useAsistanaSor(): (nesne: AsistanaSorAyrintisi['nesne'], konu: string) => void {
  const { t } = useTranslation();
  const yerlesim = useYerlesim();
  const router = useRouter();
  return useCallback(
    (nesne, konu) => {
      const islendi = asistanaSorOlayiYayinla({
        nesne,
        konu,
        soru: t('aciklama:asistan.soru', { konu }),
      });
      if (islendi) return;
      if (yerlesim === 'masaustu') kisayolTetikle();
      else void router.navigate({ to: '/asistan' });
    },
    [router, t, yerlesim],
  );
}
