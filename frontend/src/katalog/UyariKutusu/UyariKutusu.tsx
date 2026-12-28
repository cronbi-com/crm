import { WarningFilled } from '@ant-design/icons';
import { Alert } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import stiller from './UyariKutusu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export interface UyariKutusuOzellikleri {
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
  /**
   * Yanlışsa kutu kendini duyurmaz. Kutuyu saran canlı bölge ya da kutuya gelen odak duyuruyorsa seçilir.
   * Yoksa ekran okuyucu aynı metni iki kez okur. Varsayılan doğru.
   */
  duyurulur?: boolean;
}

/**
 * Dikkat isteyen durumu gösterir. Bilgi kutusundan ayrı görünür.
 * antd Alert üzerine kurulur. Rol: `status`.
 * Kayıt verilirse AI düğmesi başlık satırının sağında durur. Metin tam genişlikte kalır.
 * Acil olmayan uyarı ekranı kesmez. Bu yüzden `alert` kullanılmaz.
 */
export function UyariKutusu({
  baslik,
  children,
  eylem,
  yuzey = 'kart',
  ai,
  aiDugmesi = true,
  duyurulur = true,
}: UyariKutusuOzellikleri) {
  const { t } = useTranslation();
  return (
    <Alert
      type="warning"
      variant="filled"
      showIcon
      icon={<WarningFilled aria-hidden="true" />}
      role={duyurulur ? 'status' : 'note'}
      data-tur="uyari"
      {...aiOznitelikleri('uyari-kutusu', ai, tanim.ai.eylemler)}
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
          <span className={stiller.etiket}>{t('katalog:kutu.uyari')}</span>{' '}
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
