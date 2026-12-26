import type { TFunction } from 'i18next';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AsistanGeriBildirimi } from '@/baglanti/asistan';
import { Acilir } from '@/katalog/Gecis';
import { GeriBildirim, type GeriBildirimMetinleri } from '@/katalog/GeriBildirim';
import type { Mesaj } from '../model/konusmaDeposu';
import { icYolMu } from '../kartlar/katalog';
import { AcDugmesi } from './AcDugmesi';
import { AracAdimlari } from './AracAdimlari';
import { KaynakEtiketleri } from './KaynakEtiketleri';
import stiller from './parcalar.module.css';

/** Geri bildirim parçasının metinleri. Çeviri anahtarları düz yazılır. */
function geriBildirimMetinleri(t: TFunction): GeriBildirimMetinleri {
  return {
    soru: t('asistan:geriBildirim.soru'),
    iyi: t('asistan:geriBildirim.iyi'),
    kotu: t('asistan:geriBildirim.kotu'),
    nedenEtiketi: t('asistan:geriBildirim.nedenEtiketi'),
    nedenGonder: t('asistan:geriBildirim.nedenGonder'),
    alindi: t('asistan:geriBildirim.alindi'),
    nedenAlindi: t('asistan:geriBildirim.nedenAlindi'),
    hata: t('asistan:geriBildirim.hata'),
  };
}

type Parca = 'kaynak' | 'veri';

/**
 * Cevabın altındaki küçük satır: kaynaklar, bakılan veriler ve geri bildirim.
 * Kaynaklar ve veriler kapalı başlar. Aynı anda biri açıktır ve satırın altında açılır.
 */
export function CevapAltligi({
  mesajKimligi,
  cevap,
  geriBildirim,
}: {
  mesajKimligi: string;
  cevap: NonNullable<Mesaj['cevap']>;
  geriBildirim: ((bildirim: AsistanGeriBildirimi) => Promise<void>) | null;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [acik, acikAyarla] = useState<Parca | null>(null);
  const kaynaklar = cevap.kaynaklar.filter((k) => icYolMu(k.adres));
  const degistir = (parca: Parca) => (yeni: boolean) => acikAyarla(yeni ? parca : null);
  if (kaynaklar.length === 0 && cevap.adimlar.length === 0 && !geriBildirim) return null;
  return (
    <div className={stiller.altlik}>
      <div className={stiller.altlikSatiri}>
        {kaynaklar.length > 0 ? (
          <AcDugmesi
            acik={acik === 'kaynak'}
            degistir={degistir('kaynak')}
            parca={`${kimlik}-kaynak`}
          >
            {t('asistan:kaynak.baslik', { sayi: kaynaklar.length })}
          </AcDugmesi>
        ) : null}
        {cevap.adimlar.length > 0 ? (
          <AcDugmesi acik={acik === 'veri'} degistir={degistir('veri')} parca={`${kimlik}-veri`}>
            {t('asistan:arac.ozet', { sayi: cevap.adimlar.length })}
          </AcDugmesi>
        ) : null}
      </div>
      <div className={stiller.altlikParcalari}>
        <div id={`${kimlik}-kaynak`}>
          <Acilir acik={acik === 'kaynak'}>
            {acik === 'kaynak' ? (
              <div className={stiller.altlikParcasi}>
                <p className={stiller.kucukMetin}>
                  {cevap.uretim === 'yapay_zeka'
                    ? t('asistan:etiket.yapayZekaAciklama')
                    : t('asistan:etiket.kuralAciklama')}
                </p>
                <p className={stiller.kucukMetin}>{t('asistan:kaynak.aciklama')}</p>
                <KaynakEtiketleri kaynaklar={kaynaklar} />
              </div>
            ) : null}
          </Acilir>
        </div>
        <div id={`${kimlik}-veri`}>
          <Acilir acik={acik === 'veri'}>
            {acik === 'veri' ? <AracAdimlari adimlar={cevap.adimlar} /> : null}
          </Acilir>
        </div>
      </div>
      {geriBildirim ? (
        <GeriBildirim
          metinler={geriBildirimMetinleri(t)}
          gonder={(deger, neden) =>
            geriBildirim({
              mesaj: cevap.calismaKodu ?? mesajKimligi,
              deger,
              ...(neden ? { neden } : {}),
            })
          }
        />
      ) : null}
    </div>
  );
}
