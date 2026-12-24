import { Skeleton } from 'antd';
import { useTranslation } from 'react-i18next';
import stiller from './YukleniyorDurumu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface YukleniyorDurumuOzellikleri {
  /** Görünür metin. Varsayılan: "Yükleniyor". */
  metin?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Satır genişlikleri bir başlık ve kısa bir paragrafa benzer. */
const PARAGRAF_GENISLIKLERI = ['100%', '92%', '64%'];

/**
 * Veri gelirken görünür. antd Skeleton içeriğin yerini tutar.
 * İskeletin üstünde her zaman görünür bir yazı vardır.
 * Parça kısa bir bekleyişten sonra görünür (`gecikmeli-belir` kalıbı).
 * Cevap bu süreden önce gelirse iskelet hiç görünmez ve ekran parlamaz.
 * Ekran okuyucu durumu hemen duyar. Bekleyen yalnız görüntüdür.
 * Hareket azaltma tercihinde iskelet parıltısı durur.
 */
export function YukleniyorDurumu({ metin, ai }: YukleniyorDurumuOzellikleri) {
  const { t } = useTranslation();
  return (
    <div
      className={stiller.kok}
      role="status"
      aria-busy="true"
      data-gecis="gecikmeli-belir"
      {...aiOznitelikleri('yukleniyor-durumu', ai, tanim.ai.eylemler)}
    >
      <span className={stiller.metin}>{metin ?? t('katalog:yukleniyor.metin')}</span>
      <div className={stiller.iskelet} aria-hidden="true">
        <Skeleton
          active
          title={{ width: '40%' }}
          paragraph={{ rows: PARAGRAF_GENISLIKLERI.length, width: PARAGRAF_GENISLIKLERI }}
        />
      </div>
    </div>
  );
}
