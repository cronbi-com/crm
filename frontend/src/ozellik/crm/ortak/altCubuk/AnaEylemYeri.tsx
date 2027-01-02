import { use, type ReactNode } from 'react';
import { useKisaEkran } from './useKisaEkran';
import { AltCubukYuvasi, AnaEylemBildirimi } from './yuva';

/**
 * Yatay telefonda alt çubuk sayfanın sonundadır. Ana düğme orada aranmaz, sayfadaki yerinde çizilir.
 * Öteki boylarda ana düğme alt çubuğa taşınır.
 */
export function AnaEylemYeri({ children }: { children: ReactNode }) {
  const yerinde = useKisaEkran();
  const yuva = use(AltCubukYuvasi);
  const bildir = use(AnaEylemBildirimi);
  return (
    <AnaEylemBildirimi value={yerinde ? null : bildir}>
      <AltCubukYuvasi value={yerinde ? null : yuva}>{children}</AltCubukYuvasi>
    </AnaEylemBildirimi>
  );
}
