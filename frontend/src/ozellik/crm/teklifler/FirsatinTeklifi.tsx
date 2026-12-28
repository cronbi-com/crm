import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { paraMetni, TEKLIF_ETIKETI } from '../ortak/model';
import { useTekliflerSorgusu } from '../sorgular';

/**
 * "Teklif" aşamasındaki fırsatın üst kartında duran bölüm: en yeni teklif.
 * "Teklif hazırlayın" eylemi kartın eylem satırındadır.
 */
export function FirsatinTeklifi({ firsatKodu }: { firsatKodu: string }) {
  const { t } = useTranslation();
  // Teklifi sayfa zaten istedi (`useFirsat`). Kart ikinci kez isterse düğmelerin yeri oynar.
  const sorgu = useTekliflerSorgusu(firsatKodu, { hatadaYenidenIste: false });
  return (
    <div className={stiller.cumleler} data-bolum="firsatin-teklifi">
      <h3 className={stiller.kartAdi}>{t('crm:teklif.sonTeklif')}</h3>
      <SorguDurumu sorgu={sorgu}>
        {([teklif]) =>
          teklif ? (
            <>
              <div className={stiller.etiketler}>
                <Link to={`/crm/teklifler/${teklif.kod}`} className={stiller.kayitBaglantisi}>
                  {t('crm:teklif.kod', { kod: teklif.kod })}
                </Link>
                <DurumEtiketi durum={TEKLIF_ETIKETI[teklif.durum]} metin={teklif.durum_adi} />
              </div>
              <p className={stiller.cumle}>
                {t('crm:teklif.toplam', {
                  tutar: paraMetni(teklif.genel_toplam, teklif.para_birimi),
                })}
              </p>
            </>
          ) : (
            <p className={stiller.cumle}>{t('crm:teklif.bos')}</p>
          )
        }
      </SorguDurumu>
    </div>
  );
}
