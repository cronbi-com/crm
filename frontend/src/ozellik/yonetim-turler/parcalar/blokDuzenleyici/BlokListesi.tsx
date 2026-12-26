import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { BlokGorunumu } from '../../useKuralSurumu';
import { ayarlariListele } from './ayarlariListele';
import { AyarGorunumu } from './AyarGorunumu';
import type { TasimaYonu } from './bloklar';
import stiller from './BlokDuzenleyici.module.css';

export interface BlokListesiOzellikleri {
  bloklar: BlokGorunumu[];
  baslik: string;
  duzenlenebilir: boolean;
  islemde: boolean;
  /** Çekmece blok anahtarıyla açılır. Sıra değişse de aynı blok açık kalır. */
  onAyarla: (anahtar: string) => void;
  onTasi: (yer: number, yon: TasimaYonu) => void;
  onCikar: (yer: number) => void;
}

/**
 * Düzenleme düğmesi. Kapalıyken `disabled` yerine `aria-disabled` taşır.
 * Böylece düğme odağı kaybetmez. Tıklama kapalıyken bir şey yapmaz.
 */
function DuzenlemeDugmesi({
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
      data-odak={odak}
      aria-disabled={kapali}
      aria-label={erisim}
      className={stiller.dugme}
      onClick={() => {
        if (!kapali) onSec();
      }}
    >
      {children}
    </IkincilDugme>
  );
}

function SaltOkunurAyarlar({ blok }: { blok: BlokGorunumu }) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const kimlik = useId();
  return (
    <>
      <EylemSatiri>
        <IkincilDugme
          aria-expanded={acik}
          aria-controls={kimlik}
          aria-label={
            acik
              ? t('yonetim-turler:blok.erisim.ayarlariGizleyin', { ad: blok.ad })
              : t('yonetim-turler:blok.erisim.ayarlariGorun', { ad: blok.ad })
          }
          onClick={() => setAcik((d) => !d)}
          className={stiller.dugme}
        >
          {acik
            ? t('yonetim-turler:blok.ayarlariGizleyin')
            : t('yonetim-turler:blok.ayarlariGorun')}
        </IkincilDugme>
      </EylemSatiri>
      {acik ? (
        <AyarGorunumu
          kimlik={kimlik}
          satirlar={ayarlariListele(blok.ayarSemasi, blok.ayarlar, t)}
        />
      ) : (
        <div id={kimlik} hidden />
      )}
    </>
  );
}

/** Kural bloklarını çalışma sırasıyla numaralı liste olarak çizer. */
export function BlokListesi({
  bloklar,
  baslik,
  duzenlenebilir,
  islemde,
  onAyarla,
  onTasi,
  onCikar,
}: BlokListesiOzellikleri) {
  const { t } = useTranslation();
  return (
    <ol className={stiller.liste} aria-label={baslik}>
      {bloklar.map((blok, yer) => (
        <li key={blok.anahtar} className={stiller.blok} data-blok={blok.tur}>
          <span className={stiller.numara} aria-hidden="true">
            {yer + 1}.
          </span>
          <div className={stiller.govde}>
            <h3 className={stiller.ad}>{blok.ad}</h3>
            {blok.gorev ? <p className={stiller.gorev}>{blok.gorev}</p> : null}
            <p className={stiller.ozet} data-blok-ozeti="">
              {blok.aciklama}
            </p>
            {duzenlenebilir ? (
              <EylemSatiri>
                <DuzenlemeDugmesi
                  odak={`${yer}:ayarla`}
                  kapali={islemde}
                  onSec={() => onAyarla(blok.anahtar)}
                  erisim={t('yonetim-turler:blok.erisim.ayarlariDegistirin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.ayarlariDegistirin')}
                </DuzenlemeDugmesi>
                <DuzenlemeDugmesi
                  odak={`${yer}:yukari`}
                  kapali={islemde || yer === 0}
                  onSec={() => onTasi(yer, 'yukari')}
                  erisim={t('yonetim-turler:blok.erisim.yukariTasiyin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.yukariTasiyin')}
                </DuzenlemeDugmesi>
                <DuzenlemeDugmesi
                  odak={`${yer}:asagi`}
                  kapali={islemde || yer === bloklar.length - 1}
                  onSec={() => onTasi(yer, 'asagi')}
                  erisim={t('yonetim-turler:blok.erisim.asagiTasiyin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.asagiTasiyin')}
                </DuzenlemeDugmesi>
                <DuzenlemeDugmesi
                  odak={`${yer}:cikar`}
                  kapali={islemde}
                  onSec={() => onCikar(yer)}
                  erisim={t('yonetim-turler:blok.erisim.cikarin', { ad: blok.ad })}
                >
                  {t('yonetim-turler:blok.cikarin')}
                </DuzenlemeDugmesi>
              </EylemSatiri>
            ) : (
              <SaltOkunurAyarlar blok={blok} />
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
