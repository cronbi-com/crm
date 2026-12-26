/**
 * Ayar ve kayıt sayfalarının düzen parçaları. Parçalar yalnız yer verir. Veri ve eylem dışarıdan gelir.
 */
import type { ReactNode } from 'react';
import stiller from './duzen.module.css';
import { EylemSatiri } from '@/katalog/EylemSatiri';

export function AyarSatirlari({ etiket, children }: { etiket: string; children: ReactNode }) {
  return (
    <ul className={stiller.satirlar} aria-label={etiket}>
      {children}
    </ul>
  );
}

export interface AyarSatiriOzellikleri {
  kod: string;
  /** Kaydın adı. Satırın başlığıdır. */
  ad: string;
  /** Adın yanındaki durum etiketi. */
  durum?: ReactNode;
  /** Adın altındaki kısa bilgi. */
  altBilgi?: ReactNode;
  /** Kaydın ayrıntısı. Geniş ekranda orta sütunda durur. */
  children?: ReactNode;
  /** Satırın düğmeleri. Geniş ekranda sağda durur. */
  eylemler?: ReactNode;
  /** Satırın altında açılan bölüm. */
  alt?: ReactNode;
}

/**
 * Bir ayar kaydının satırı. Telefonda parçalar alt alta durur.
 * Geniş ekranda kayıt tek satırdır: solda ad, ortada ayrıntı, sağda düğmeler.
 */
export function AyarSatiri({
  kod,
  ad,
  durum,
  altBilgi,
  children,
  eylemler,
  alt,
}: AyarSatiriOzellikleri) {
  return (
    <li className={stiller.satir} data-kod={kod} data-icerik={children ? 'var' : 'yok'}>
      <div className={stiller.kimlik}>
        <div className={stiller.adSatiri}>
          <h3 className={stiller.ad}>{ad}</h3>
          {durum}
        </div>
        {altBilgi}
      </div>
      {children ? <div className={stiller.icerik}>{children}</div> : null}
      {eylemler ? <EylemSatiri>{eylemler}</EylemSatiri> : null}
      {alt ? <div className={stiller.alt}>{alt}</div> : null}
    </li>
  );
}

/**
 * İki sütunlu düzen. Geniş ekranda solda kullanıcının işi, sağda okuduğu bilgi durur.
 * Dar ekranda yan sütun işin altına iner. Klavye sırası görünen sırayla aynıdır.
 */
export function IkiSutun({ yan, children }: { yan: ReactNode; children: ReactNode }) {
  return (
    <div className={stiller.sarmal} data-iki-sutun>
      <div className={stiller.sutunlar}>
        <div className={stiller.sutun}>{children}</div>
        <div className={stiller.sutun}>{yan}</div>
      </div>
    </div>
  );
}
