import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { paraMetni, TEKLIF_ETIKETI } from '../ortak/model';
import { Bolum, KayitKarti } from '../ortak/parcalar';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { useTekliflerSorgusu } from '../sorgular';

/**
 * Fırsatın teklifleri ve "Teklif hazırlayın" bağlantısı.
 * Kapalı fırsatta yeni teklif hazırlanmaz. Eski teklifler görünür.
 * Yazamayan kullanıcı teklifleri görür ama yeni teklif hazırlayamaz.
 * En yeni teklif üst karttaysa burada yalnız eski teklifler durur. Eski teklif yoksa bölüm çizilmez.
 */
export function Teklifler({
  firsatKodu,
  acik,
  sonTeklifUstte = false,
}: {
  firsatKodu: string;
  acik: boolean;
  sonTeklifUstte?: boolean;
}) {
  const { t } = useTranslation();
  // Son teklif üst karttaysa hatayı üst kart gösterir. Bu bölüm teklifi yeniden isterse kart oynar.
  const sorgu = useTekliflerSorgusu(firsatKodu, { hatadaYenidenIste: !sonTeklifUstte });
  const izin = useFirsatIzinleri();
  // Üst kart yüklenmeyi ve hatayı zaten gösterir.
  if (sonTeklifUstte && (sorgu.data?.length ?? 0) < 2) return null;
  const baslik = sonTeklifUstte ? t('crm:teklif.eskiTeklifler') : t('crm:teklif.listeBasligi');
  return (
    <Bolum baslik={baslik}>
      <SorguDurumu sorgu={sorgu}>
        {(teklifler) =>
          teklifler.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:teklif.bos')}</p>
          ) : (
            <ul className={stiller.liste} aria-label={baslik}>
              {teklifler.slice(sonTeklifUstte ? 1 : 0).map((teklif) => (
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
      {acik && izin.yazabilir && !sonTeklifUstte ? (
        <Link to={`/crm/firsatlar/${firsatKodu}/teklif`} className={stiller.kayitBaglantisi}>
          {t('crm:teklif.hazirla')}
        </Link>
      ) : null}
    </Bolum>
  );
}
