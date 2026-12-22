import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { paraMetni, TEKLIF_ETIKETI } from '../ortak/model';
import { Bolum, KayitKarti } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import { useTekliflerSorgusu } from '../sorgular';

/**
 * Fırsatın teklifleri ve "Teklif hazırlayın" bağlantısı.
 * Kapalı fırsatta yeni teklif hazırlanmaz. Eski teklifler görünür.
 * Yazamayan kullanıcı teklifleri görür ama yeni teklif hazırlayamaz.
 */
export function Teklifler({ firsatKodu, acik }: { firsatKodu: string; acik: boolean }) {
  const { t } = useTranslation();
  const sorgu = useTekliflerSorgusu(firsatKodu);
  const izin = useIzinler();
  return (
    <Bolum baslik={t('crm:teklif.listeBasligi')}>
      <SorguDurumu sorgu={sorgu}>
        {(teklifler) =>
          teklifler.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:teklif.bos')}</p>
          ) : (
            <ul className={stiller.liste} aria-label={t('crm:teklif.listeBasligi')}>
              {teklifler.map((teklif) => (
                <KayitKarti
                  key={teklif.kod}
                  kod={teklif.kod}
                  adres={`/crm/teklifler/${teklif.kod}`}
                  baslik={t('crm:teklif.kod', { kod: teklif.kod })}
                >
                  <div className={stiller.etiketler}>
                    <DurumEtiketi durum={TEKLIF_ETIKETI[teklif.durum]} metin={teklif.durum_adi} />
                  </div>
                  <p className={stiller.cumle}>
                    {t('crm:teklif.toplam', {
                      tutar: paraMetni(teklif.genel_toplam, teklif.para_birimi),
                    })}
                  </p>
                </KayitKarti>
              ))}
            </ul>
          )
        }
      </SorguDurumu>
      {acik && izin.yazabilir ? (
        <Link to={`/crm/firsatlar/${firsatKodu}/teklif`} className={stiller.kayitBaglantisi}>
          {t('crm:teklif.hazirla')}
        </Link>
      ) : null}
    </Bolum>
  );
}
