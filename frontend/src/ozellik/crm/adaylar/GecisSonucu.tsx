import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import stiller from '../ortak/crm.module.css';
import { adayDurumMetni } from '../ortak/model';
import type { KayitSonucu } from './useGorusmeSonucu';
import { useSabirsizDokunus } from './useSabirsizDokunus';

interface GorusmeKaydi {
  /** İletiyi gösterecek adayın kodu. Başka aday iletiyi almaz. */
  hedef: string;
  cumle: string;
  /** Kaydedilen adayın adı ve adresi. Kişi yanlış kaydı buradan açıp düzeltir. */
  ad: string;
  adres: string;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Önceki adayın kaydı. Sıradaki adayın sayfası bunu bir kez söyler. */
    gorusmeKaydi?: GorusmeKaydi;
  }
}

/** Sıradaki adaya taşınan ileti. */
export const gecisIletisi = (
  t: TFunction,
  { durumDegisti, aday }: KayitSonucu,
  kayit: Pick<GorusmeKaydi, 'hedef' | 'ad' | 'adres'>,
): { gorusmeKaydi: GorusmeKaydi } => ({
  gorusmeKaydi: {
    ...kayit,
    cumle:
      durumDegisti && aday
        ? t('crm:aday.gecisSonucu', { ad: kayit.ad, durum: adayDurumMetni(t, aday) })
        : t('crm:aday.gecisNotu', { ad: kayit.ad }),
  },
});

/** Kaydedip gelen kişinin fazladan dokunuşu yeni adayı aramaz. Aday ekrana gelince bir kez çalışır. */
export function useGecisKorumasi(hazir: boolean) {
  const gelis = useRouterState({ select: ({ location }) => location.state.gorusmeKaydi });
  const [gecisle] = useState(gelis !== undefined);
  useSabirsizDokunus(gecisle && hazir);
}

/**
 * Önceki adayın sonucu. Sıradaki adayın ekranında bir kez yazar. Odak buraya gelir, ekran okuyucu okur.
 * İleti ekrana gelince tarayıcı geçmişinden silinir. Yenileme ve geri dönüş onu yeniden göstermez.
 */
export function GecisSonucu({ kod }: { kod: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const gelen = useRouterState({
    // Yönlendirici yeni sayfayı önce en üste alır. İleti ondan sonra silinir, yoksa sayfa ortadan açılır.
    select: ({ location, resolvedLocation }) =>
      resolvedLocation?.href === location.href && location.state.gorusmeKaydi?.hedef === kod
        ? location.state.gorusmeKaydi
        : undefined,
  });
  const [kayit, setKayit] = useState<GorusmeKaydi | null>(null);
  if (gelen && gelen !== kayit) setKayit(gelen);
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!gelen) return;
    kutu.current?.focus({ preventScroll: true });
    // Süzgeç adreste kalır. Yalnız ileti silinir.
    void gezin({ to: '.', search: true, replace: true, state: {}, resetScroll: false });
  }, [gelen, gezin]);
  if (kayit === null) return null;
  return (
    <div ref={kutu} tabIndex={-1} data-parca="gecis-sonucu">
      <BilgiKutusu
        eylem={
          <Link to={kayit.adres} className={stiller.kayitBaglantisi}>
            {t('crm:aday.oncekineDon', { ad: kayit.ad })}
          </Link>
        }
      >
        {kayit.cumle}
      </BilgiKutusu>
    </div>
  );
}
