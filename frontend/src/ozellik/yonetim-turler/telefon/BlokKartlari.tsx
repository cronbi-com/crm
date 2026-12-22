import { Collapse } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { AyarGorunumu, ayarlariListele, type TasimaYonu } from '../parcalar/blokDuzenleyici';
import type { BlokGorunumu } from '../useKuralSurumu';
import stiller from './telefon.module.css';

export interface BlokKartlariOzellikleri {
  bloklar: BlokGorunumu[];
  baslik: string;
  duzenlenebilir: boolean;
  islemde: boolean;
  onAyarla: (anahtar: string) => void;
  onTasi: (yer: number, yon: TasimaYonu) => void;
  onCikar: (yer: number) => void;
}

/**
 * Düzenleme düğmesi. Kapalıyken `disabled` yerine `aria-disabled` taşır.
 * Böylece düğme odağı kaybetmez. `data-odak` değeri odağı taşımadan sonra geri getirir.
 */
function Dugme({
  odak,
  kapali,
  onSec,
  erisim,
  children,
}: {
  odak: string;
  kapali: boolean;
  onSec: () => void;
  erisim: string;
  children: ReactNode;
}) {
  return (
    <IkincilDugme
      block
      data-odak={odak}
      aria-disabled={kapali}
      aria-label={erisim}
      onClick={() => {
        if (!kapali) onSec();
      }}
    >
      {children}
    </IkincilDugme>
  );
}

/** Kural blokları telefonda numaralı kartlardır. Her kart kendi düğmelerini taşır. */
export function BlokKartlari({
  bloklar,
  baslik,
  duzenlenebilir,
  islemde,
  onAyarla,
  onTasi,
  onCikar,
}: BlokKartlariOzellikleri) {
  const { t } = useTranslation();
  return (
    <ol className={stiller.numaraliListe} aria-label={baslik}>
      {bloklar.map((blok, yer) => (
        <li key={blok.anahtar} className={stiller.kart} data-blok={blok.tur}>
          <h3 className={`${stiller.kartBasligi} ${stiller.siraNo}`}>{blok.ad}</h3>
          {blok.gorev ? <p className={stiller.ikincilMetin}>{blok.gorev}</p> : null}
          <p className={stiller.metin} data-blok-ozeti="">
            {blok.aciklama}
          </p>
          {duzenlenebilir ? (
            <div className={stiller.dugmeler}>
              <div className={stiller.genisHucre}>
                <Dugme
                  odak={`${yer}:ayarla`}
                  kapali={islemde}
                  onSec={() => onAyarla(blok.anahtar)}
                  erisim={t('yonetim-turler:blok.erisim.ayarlariDegistirin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.ayarlariDegistirin')}
                </Dugme>
              </div>
              <Dugme
                odak={`${yer}:yukari`}
                kapali={islemde || yer === 0}
                onSec={() => onTasi(yer, 'yukari')}
                erisim={t('yonetim-turler:blok.erisim.yukariTasiyin', { ad: blok.ad })}
              >
                {t('yonetim-turler:telefon.yukari')}
              </Dugme>
              <Dugme
                odak={`${yer}:asagi`}
                kapali={islemde || yer === bloklar.length - 1}
                onSec={() => onTasi(yer, 'asagi')}
                erisim={t('yonetim-turler:blok.erisim.asagiTasiyin', { ad: blok.ad })}
              >
                {t('yonetim-turler:telefon.asagi')}
              </Dugme>
              <div className={stiller.genisHucre}>
                <Dugme
                  odak={`${yer}:cikar`}
                  kapali={islemde}
                  onSec={() => onCikar(yer)}
                  erisim={t('yonetim-turler:blok.erisim.cikarin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.cikarin')}
                </Dugme>
              </div>
            </div>
          ) : (
            <Collapse
              className={stiller.icAcilir}
              bordered={false}
              items={[
                {
                  key: 'ayarlar',
                  label: t('yonetim-turler:blok.ayarlariGorun'),
                  children: (
                    <AyarGorunumu
                      kimlik={`ayar-${blok.anahtar}`}
                      satirlar={ayarlariListele(blok.ayarSemasi, blok.ayarlar, t)}
                    />
                  ),
                },
              ]}
            />
          )}
        </li>
      ))}
    </ol>
  );
}
