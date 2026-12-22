import type { ReactElement, ReactNode } from 'react';
import { aiDugmesiBaglami, type AiBaglami, type AiEylemTuru } from '@/katalog/ai';
import { AiDugmesi } from './AiDugmesi';
import stiller from './AiDugmesi.module.css';

/**
 * Ana AI düğmesinin yerleşim yardımcıları.
 *
 * Her alanda tek bir AI düğmesi olur. Düğmenin yeri her yerde aynıdır:
 * - Alan (kart, cevap bölümü, grafik, kutu): başlık satırının sağı. Başlık yoksa ilk satırın sağı.
 * - Satır (liste ve tablo): satırın sonu. Düğme yalnız simgedir.
 * Düğme akışın içindedir. Metnin üstüne binmez. Mutlak konumla içeriğin üstüne konmaz.
 * Yerleşimi bu dosya ve ana düğmenin stili verir. Parça ve özellik düğmeyi kendisi boyamaz.
 */

export interface AiAlani {
  /** Alanın AI düğmesi. Düğme gerekmiyorsa `null`. */
  dugme: ReactElement | null;
  /**
   * İlk satır kabının sınıfı. Düğme yoksa `undefined`.
   * Kabın ilk öğesi ile düğme aynı satırda durur. Diğer öğeler tam genişliktedir.
   */
  kabSinifi: string | undefined;
}

/**
 * Bir alanın AI düğmesini ve yerleşim sınıfını hazırlar.
 *
 * Parça `kabSinifi` sınıfını başlığı taşıyan kaba ekler. Düğmeyi başlıktan hemen sonra çizer.
 * Böylece düğme başlık satırının sağında durur. Odak sırası da başlıktan sonra gelir.
 * Başlık yoksa iki yol vardır:
 * 1. Parça düğmeyi ilk cümleden sonra çizer. Düğme o cümlenin sağında durur. Örneğin grafik özeti.
 * 2. İlk öğe büyük yazı ya da liste ise parça düğmeyi kabın en başına koyar.
 *    Düğme kendi satırında sağda durur. İçerik daralmaz.
 * Kayıt yoksa, eylem yoksa ya da `acik` yanlışsa düğme çizilmez ve kap değişmez.
 */
export function aiAlani(
  ai: AiBaglami | undefined,
  varsayilanEylemler: readonly AiEylemTuru[],
  acik = true,
): AiAlani {
  const baglam = aiDugmesiBaglami(ai, varsayilanEylemler, acik);
  if (!baglam) return { dugme: null, kabSinifi: undefined };
  return { dugme: <AiDugmesi ai={baglam} yer="baslik" />, kabSinifi: stiller.ilkSatirKabi };
}

/** Kap sınıfını parçanın kendi sınıfıyla birleştirir. */
export function kapSinifi(parcaSinifi: string | undefined, alan: AiAlani): string | undefined {
  if (!alan.kabSinifi) return parcaSinifi;
  return parcaSinifi ? `${parcaSinifi} ${alan.kabSinifi}` : alan.kabSinifi;
}

export interface AiBaslikSatiriOzellikleri {
  /** Alanın AI bağlamı. Kayıt yoksa yalnız başlık çizilir. */
  ai?: AiBaglami;
  /** Parçanın varsayılan AI eylemleri. Genelde `tanim.ai.eylemler`. */
  varsayilanEylemler: readonly AiEylemTuru[];
  /** Yanlışsa düğme çizilmez. Özellik aynı alana kendi düğmesini koyduysa bunu kullanır. */
  acik?: boolean;
  /** Başlık satırının içeriği. Örneğin başlık ya da etiket ve başlık. */
  children: ReactNode;
}

/**
 * Başlık satırı: solda başlık, sağ üstte AI düğmesi.
 * Başlık bir kabın tek çocuğu değilse (örneğin antd kartının başlık yuvası) bu parça kullanılır.
 * Düğme gerekmiyorsa yalnız içerik çizilir. Kap eklenmez.
 */
export function AiBaslikSatiri({
  ai,
  varsayilanEylemler,
  acik = true,
  children,
}: AiBaslikSatiriOzellikleri) {
  const baglam = aiDugmesiBaglami(ai, varsayilanEylemler, acik);
  if (!baglam) return <>{children}</>;
  return (
    <div className={stiller.baslikSatiri}>
      <div className={stiller.baslikIcerigi}>{children}</div>
      <AiDugmesi ai={baglam} yer="baslik" />
    </div>
  );
}
