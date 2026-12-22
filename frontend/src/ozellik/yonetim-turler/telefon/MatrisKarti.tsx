import { Tag } from 'antd';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import type { TurSatiri } from '../useTurlerSayfasi';
import type { TurKarti } from '../useTurMatrisi';
import { BlokEtiketleri } from './BlokEtiketleri';
import { KademeIzgarasi } from './KademeIzgarasi';
import { turAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

/**
 * Bir türün kartı: geçerli sürüm, bloklar ve kota seviyeleri.
 * Kartın AI düğmesi başlık satırının sağındadır. Başlık gizliyse düğmeyi kartı içeren bölüm taşır.
 */
export function MatrisKarti({
  kart,
  satir,
  baslikGizli = false,
}: {
  kart: TurKarti;
  satir?: TurSatiri | undefined;
  baslikGizli?: boolean;
}) {
  const { t } = useTranslation();
  const Kok = baslikGizli ? 'div' : 'li';
  const ai = turAi(t, kart.kod, kart.ad);
  return (
    <Kok className={stiller.kart}>
      {baslikGizli ? null : (
        <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.kartUst}>
            <h3 className={stiller.kartBasligi}>
              <Link
                to="/yonetim/turler/$tur"
                params={{ tur: kart.kod }}
                className={stiller.baglanti}
              >
                {kart.ad}
              </Link>
            </h3>
            {kart.surumAdi ? (
              <Tag className={stiller.etiket} data-yon="notr" variant="filled">
                {kart.surumAdi}
              </Tag>
            ) : null}
          </div>
        </AiBaslikSatiri>
      )}
      {satir ? <p className={stiller.ikincilMetin}>{satir.ortakCumlesi}</p> : null}
      {kart.surumEtiketi && kart.surumAdresi ? (
        <div className={stiller.etiketler}>
          <DurumEtiketi
            durum={kart.surumEtiketi.durum}
            metin={kart.surumEtiketi.metin}
            ai={yalnizBaglam(ai)}
          />
          <Link to={kart.surumAdresi} className={stiller.baglanti}>
            {t('yonetim-turler:matris.surumuGorun')}
          </Link>
        </div>
      ) : null}
      <p className={stiller.metin}>{kart.blokCumlesi}</p>
      <BlokEtiketleri uygulananlar={kart.uygulananlar} uygulanmayanlar={kart.uygulanmayanlar} />
      {kart.kademeler.map((tablo) => (
        <KademeIzgarasi key={tablo.katki} tablo={tablo} />
      ))}
    </Kok>
  );
}
