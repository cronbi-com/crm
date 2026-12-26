import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import type { YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

/**
 * Son geçişler: hangi anahtar yerini hangi anahtara bıraktı, ne zaman ve neden?
 * Geçiş cümlesini sunucu yazar. Ekran yalnız anı gün adıyla ve saatiyle yazar.
 * Geçiş yoksa bölüm çizilmez.
 */
export function Gecisler({ model }: { model: YapayZekaModeli }) {
  const { t } = useTranslation();
  const { gecisler } = model;
  // Geçiş yoksa söylenecek bir şey yoktur. Boş bölüm yer tutmaz.
  if (gecisler.durum === 'hazir' && gecisler.bos) return null;
  return (
    <Bolum baslik={t('yapay-zeka:gecisler.baslik')}>
      <p className={ortak.cumle}>{t('yapay-zeka:gecisler.aciklama')}</p>
      {gecisler.durum === 'hata' ? (
        <HataDurumu
          baslik={t('yapay-zeka:gecisler.okunamadi')}
          tekrarDene={gecisler.tekrarDene}
          yuzey="yok"
        />
      ) : gecisler.durum !== 'hazir' ? (
        <YukleniyorDurumu metin={t('yapay-zeka:durum.parcaYukleniyor')} />
      ) : (
        <>
          <p className={ortak.cumle}>{gecisler.toplamCumlesi}</p>
          <ol className={stiller.gecisler} aria-label={t('yapay-zeka:gecisler.liste')}>
            {gecisler.satirlar.map((gecis) => (
              <li key={gecis.kod} className={stiller.gecis} data-gecis-kodu={gecis.kod}>
                {gecis.zaman ? <p className={stiller.gecisZamani}>{gecis.zaman}</p> : null}
                <p className={ortak.cumle}>{gecis.cumle}</p>
              </li>
            ))}
          </ol>
          {gecisler.sayfaSayisi > 1 ? (
            <div className={ortak.cumleler}>
              <p className={ortak.ikincilCumle}>
                {t('yapay-zeka:gecisler.sayfa', {
                  sayfa: gecisler.sayfa,
                  toplam: gecisler.sayfaSayisi,
                })}
              </p>
              <EylemSatiri>
                <IkincilDugme disabled={gecisler.sayfa <= 1} onClick={gecisler.oncekiSayfa}>
                  {t('yapay-zeka:gecisler.onceki')}
                </IkincilDugme>
                <IkincilDugme
                  disabled={gecisler.sayfa >= gecisler.sayfaSayisi}
                  onClick={gecisler.sonrakiSayfa}
                >
                  {t('yapay-zeka:gecisler.sonraki')}
                </IkincilDugme>
              </EylemSatiri>
            </div>
          ) : null}
        </>
      )}
    </Bolum>
  );
}
