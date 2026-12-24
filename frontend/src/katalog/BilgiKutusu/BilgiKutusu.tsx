import { InfoCircleFilled } from '@ant-design/icons';
import { Alert } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import stiller from './BilgiKutusu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export interface BilgiKutusuOzellikleri {
  baslik?: string;
  children: ReactNode;
  /** İsteğe bağlı eylem. Örneğin ikincil bir düğme. Metnin altında durur. */
  eylem?: ReactNode;
  /**
   * "kart": kutu kendi renkli zemininde durur. Varsayılan budur.
   * "yok": kutu zeminsiz durur. İkon, renk ve söz kalır.
   * Kutu zaten bir kartın içindeyse bunu seçin. Kutu içinde kutu olmaz.
   */
  yuzey?: 'kart' | 'yok';
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa kutu AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/**
 * Yardımcı bilgiyi gösterir. Uyarı kutusundan ayrı görünür.
 * antd Alert üzerine kurulur. Rol: `note`.
 * Kayıt verilirse AI düğmesi başlık satırının sağında durur. Metin tam genişlikte kalır.
 */
export function BilgiKutusu({
  baslik,
  children,
  eylem,
  yuzey = 'kart',
  ai,
  aiDugmesi = true,
}: BilgiKutusuOzellikleri) {
  const { t } = useTranslation();
  return (
    <Alert
      type="info"
      variant="filled"
      showIcon
      icon={<InfoCircleFilled aria-hidden="true" />}
      role="note"
      data-tur="bilgi"
      {...aiOznitelikleri('bilgi-kutusu', ai, tanim.ai.eylemler)}
      data-yuzey={yuzey}
      // Başlık yoksa söz ve metin aynı satırda başlar. Kutu boş satır tutmaz.
      data-tek-satir={!baslik && !ai ? '' : undefined}
      className={stiller.kok}
      classNames={{
        icon: stiller.ikon,
        section: stiller.bolum,
        title: stiller.baslikSatiri,
        description: stiller.aciklama,
      }}
      title={
        <AiBaslikSatiri ai={ai} varsayilanEylemler={tanim.ai.eylemler} acik={aiDugmesi}>
          <span className={stiller.etiket}>{t('katalog:kutu.bilgi')}</span>
          {baslik ? <strong className={stiller.baslik}>{baslik}</strong> : null}
        </AiBaslikSatiri>
      }
      description={
        <>
          <div>{children}</div>
          {eylem ? <div className={stiller.eylem}>{eylem}</div> : null}
        </>
      }
    />
  );
}
