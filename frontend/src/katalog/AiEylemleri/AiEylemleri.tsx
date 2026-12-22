import { useTranslation } from 'react-i18next';
import { AiEylemCubugu } from '@/katalog/AiEylemCubugu';
import type { AiBaglami, AiEylemTuru } from '@/katalog/ai';

export interface AiEylemleriOzellikleri {
  /**
   * Eylemlerin ilgili olduğu şeyin yalın adı. Örneğin "Kasım 2026 hakedişi".
   * Ekranda görünmez. Ekran okuyucu her düğmede bu adı da okur.
   */
  konu: string;
  /** Verilirse "Açıklayın" düğmesi çizilir. Açıklama panelini açar. */
  aciklayin?: () => void;
  /** Verilirse "Asistana sorun" düğmesi çizilir. Asistanı bu konuyla açar. */
  asistanaSorun?: () => void;
  /** Verilirse "Taslak hazırlayın" düğmesi çizilir. Taslağı bir insan onaylar. */
  taslakHazirlayin?: () => void;
  /** Parçanın AI bağlamı. Eylem düğmeleri kendisi AI eylemi sunmaz. */
  ai?: AiBaglami;
}

const SIRA = ['acikla', 'sor', 'taslak'] as const satisfies readonly AiEylemTuru[];

/**
 * Bir tutarın ya da durumun yanındaki yapay zekâ eylemleri.
 * Ana parça AiEylemCubugu'dur. Bu parça onun "satir" biçimini kullanır.
 * Böylece uygulamada tek bir AI eylem düğmesi tasarımı vardır.
 * Her eylem gerçek bir `button` öğesidir. Tab ile her eyleme gidilir.
 * Bu parça tutar göstermez ve hesap yapmaz.
 */
export function AiEylemleri({
  konu,
  aciklayin,
  asistanaSorun,
  taslakHazirlayin,
  ai,
}: AiEylemleriOzellikleri) {
  const { t } = useTranslation();
  const isleyiciler: Partial<Record<AiEylemTuru, () => void>> = {
    acikla: aciklayin,
    sor: asistanaSorun,
    taslak: taslakHazirlayin,
  };
  // Sunucu bir eylemi kapattıysa düğme kapalı görünür ve nedenini söyler.
  const yasakEylemler = ai?.yasakEylemler ?? [];
  const eylemler = SIRA.filter(
    (eylem) => isleyiciler[eylem] && !yasakEylemler.some((y) => y.eylem === eylem),
  );
  if (eylemler.length === 0 && yasakEylemler.length === 0) return null;

  return (
    <AiEylemCubugu
      bicim="satir"
      parca="ai-eylemleri"
      ai={ai}
      eylemler={eylemler}
      yasakEylemler={yasakEylemler}
      konu={konu}
      etiket={t('aciklama:eylem.grup', { konu })}
      sec={(eylem) => isleyiciler[eylem]?.()}
    />
  );
}
