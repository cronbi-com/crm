import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { Bolum } from './parcalar';

/**
 * Kaydın satış temsilcisini değiştiren bölüm. Yalnız atama izni olan kullanıcı görür.
 * Hesabı kapanan temsilci sunucunun listesinde yoktur. Adı yine görünsün diye seçeneklere eklenir.
 */
export function SorumluSecimi({
  sahipKodu,
  sahipAdi,
  sorumlular,
  bekliyor,
  degistir,
  children,
}: {
  sahipKodu: string;
  sahipAdi: string;
  sorumlular: readonly { kod: string; ad: string }[];
  bekliyor: boolean;
  degistir: (kod: string) => void;
  /** Seçimin altındaki açıklama ve sonuç. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const listede = sorumlular.some((s) => s.kod === sahipKodu);
  const kisiler = listede ? sorumlular : [{ kod: sahipKodu, ad: sahipAdi }, ...sorumlular];
  return (
    <Bolum baslik={t('crm:alan.sorumlu')}>
      <MarkaliSecim
        etiket={t('crm:aday.sorumluEtiketi')}
        gizliEtiket
        value={sahipKodu}
        disabled={bekliyor}
        onChange={degistir}
        options={kisiler.map((s) => ({ value: s.kod, label: s.ad }))}
      />
      {children}
    </Bolum>
  );
}
