import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { TEKLIF_ETIKETI } from '../ortak/model';
import { useTekliflerSorgusu } from '../sorgular';
import { TeklifTutari } from './Paketler';
import { TeklifEylemleri } from './Teklifler';

/** Fırsatın en yeni teklifi: numarası, durumu, tutarı ve düğmeleri. Eskileri `Teklifler` çizer. */
export function FirsatinTeklifi({ firsatKodu, acik }: { firsatKodu: string; acik: boolean }) {
  const { t } = useTranslation();
  // Teklifi sayfa zaten istedi (`useFirsat`). Bölüm ikinci kez isterse düğmelerin yeri oynar.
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
              <div className={stiller.tutarSatiri}>
                <div className={stiller.cumleler}>
                  <TeklifTutari teklif={teklif} />
                </div>
                <TeklifEylemleri teklif={teklif} acik={acik} />
              </div>
            </>
          ) : (
            <p className={stiller.cumle}>{t('crm:teklif.bos')}</p>
          )
        }
      </SorguDurumu>
    </div>
  );
}
