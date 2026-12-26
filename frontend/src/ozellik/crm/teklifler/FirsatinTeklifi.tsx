import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { paraMetni, TEKLIF_ETIKETI } from '../ortak/model';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { useTekliflerSorgusu } from '../sorgular';

/**
 * "Teklif" aşamasındaki fırsatın üst kartında duran bölüm: en yeni teklif ve "Teklif hazırlayın" düğmesi.
 * Kartın ana düğmesi sıradaki aşamadır. Bu yüzden buradaki düğme ikincildir.
 */
export function FirsatinTeklifi({ firsatKodu }: { firsatKodu: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const sorgu = useTekliflerSorgusu(firsatKodu);
  const izin = useFirsatIzinleri();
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
      {izin.yazabilir ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={() => void gezin({ to: `/crm/firsatlar/${firsatKodu}/teklif` })}>
            {t('crm:teklif.hazirla')}
          </IkincilDugme>
        </div>
      ) : null}
    </div>
  );
}
