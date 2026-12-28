import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ASISTAN_ACIK } from '@/baglanti/kip';
import { MagnifyingGlassIcon } from '@/tasarim/simge';
import { useKisayol } from '@/uygulama/hooks/useKisayol';
import type { GezinmeOgesi } from './gezinme';
import stiller from './AramaGirisi.module.css';

const ARAMA_KIMLIGI = 'crm-ara';

/**
 * Üst çubuktaki kayıt araması girişi. İki kabuk da aynı parçayı kullanır ve tek dokunuşla açılır.
 * Telefonda yalnız simge görünür. Adını ekran okuyucu okur.
 * Rolü arama sayfasını görmeyen kullanıcıda parça çizilmez.
 *
 * Asistan açıksa Ctrl+K asistanı açar, orada da kayıtlar bulunur.
 * Asistanın olmadığı kurulumda Ctrl+K bu sayfayı açar.
 */
export function AramaGirisi({
  ogeler,
  kisa = false,
}: {
  /** Rolün menüsündeki satış ekranları. */
  ogeler: readonly GezinmeOgesi[];
  kisa?: boolean;
}) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const oge = ogeler.find((o) => o.kimlik === ARAMA_KIMLIGI);
  const yol = oge?.yol;
  const ac = useCallback(() => {
    if (yol) void gezin({ to: yol });
  }, [gezin, yol]);
  useKisayol(ac, !ASISTAN_ACIK && yol !== undefined);
  if (!yol) return null;
  return (
    <Link
      to={yol}
      className={stiller.giris}
      data-kisa={kisa || undefined}
      aria-label={t('ortak:kabuk.kayitAra')}
      title={t('ortak:kabuk.kayitAra')}
      aria-keyshortcuts={ASISTAN_ACIK ? undefined : 'Control+K Meta+K'}
    >
      <MagnifyingGlassIcon aria-hidden size="1.25em" />
      {kisa ? null : <span aria-hidden="true">{t('ortak:kabuk.kayitAra')}</span>}
      {kisa || ASISTAN_ACIK ? null : (
        <kbd className={stiller.kisayol} aria-hidden="true">
          Ctrl K
        </kbd>
      )}
    </Link>
  );
}
