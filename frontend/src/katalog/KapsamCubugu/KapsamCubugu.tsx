import {
  AppstoreOutlined,
  CalendarOutlined,
  CloseOutlined,
  FilterOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Tag } from 'antd';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import stiller from './KapsamCubugu.module.css';
import { tanim } from './tanim';

/** Kapsam parçasının türü. Her tür kendi ikonuyla ayrı görünür. */
export type KapsamParcasiTuru = 'ekran' | 'ay' | 'kayit' | 'suzgec';

export interface KapsamParcasi {
  /** Sabit anahtar. Süzgeçte adres anahtarıdır, örneğin `durum`. */
  anahtar: string;
  tur: KapsamParcasiTuru;
  /** Ekranda yazan kısa söz. Örneğin "Durum: Onay bekliyor". */
  etiket: string;
  /** Doğruysa parçanın yanında kaldırma düğmesi çizilir. */
  kaldirilabilir?: boolean;
}

export interface KapsamCubuguOzellikleri {
  parcalar: readonly KapsamParcasi[];
  /** Kaldırma düğmesi bunu çağırır. Ekran yeni adresi geçmişe ekler. */
  kaldir?: (parca: KapsamParcasi) => void;
  /** Parçanın AI bağlamı. Çubuk bir kayıt göstermez. Genelde boş kalır. */
  ai?: AiBaglami;
}

const IKONLAR: Record<
  KapsamParcasiTuru,
  ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>
> = {
  ekran: AppstoreOutlined,
  ay: CalendarOutlined,
  kayit: UserOutlined,
  suzgec: FilterOutlined,
};

/**
 * Kapsam çubuğu. Ekranın, ayın, seçili kaydın ve süzgeçlerin kısa listesidir.
 * Asistan aynı kapsamı görür. Kullanıcı neye soru sorduğunu buradan bilir.
 * Süzgeç ve kayıt parçaları kaldırılabilir. Kaldırma yeni bir geçmiş adımıdır.
 * Geri düğmesi kaldırılan parçayı geri getirir.
 */
export function KapsamCubugu({ parcalar, kaldir, ai }: KapsamCubuguOzellikleri) {
  const { t } = useTranslation();
  if (parcalar.length === 0) return null;
  return (
    <div className={stiller.kok} {...aiOznitelikleri('kapsam-cubugu', ai, tanim.ai.eylemler)}>
      <span className={stiller.giris}>{t('katalog:kapsamCubugu.giris')}</span>
      <ul className={stiller.liste} aria-label={t('katalog:kapsamCubugu.listeAdi')}>
        {parcalar.map((parca) => {
          const Ikon = IKONLAR[parca.tur];
          const kaldirilir = parca.kaldirilabilir === true && kaldir !== undefined;
          return (
            <li key={`${parca.tur}-${parca.anahtar}`} className={stiller.oge}>
              <Tag
                variant="filled"
                className={stiller.parca}
                data-tur={parca.tur}
                data-kaldirilir={kaldirilir ? 'evet' : 'hayir'}
              >
                <Ikon aria-hidden className={stiller.ikon} />
                <span className={stiller.etiket}>{parca.etiket}</span>
                {kaldirilir ? (
                  <button
                    type="button"
                    className={stiller.kaldir}
                    aria-label={t('katalog:kapsamCubugu.kaldirin', { etiket: parca.etiket })}
                    onClick={() => kaldir(parca)}
                  >
                    <CloseOutlined aria-hidden />
                  </button>
                ) : null}
              </Tag>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
