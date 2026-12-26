import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ListePenceresi } from '../ortak/liste/ListePenceresi';
import gonderim from './gonderim.module.css';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';

type Ozet = NonNullable<EpostaGonderimModeli['ozet']>;

/** E-postanın kısa özeti. Kullanıcı kime, hangi marka adına ve neyi göndereceğini okur. */
export function GonderimOzeti({ ozet }: { ozet: Ozet }) {
  const { t } = useTranslation();
  const satirlar: { ad: string; degerler: string[] }[] = [
    { ad: t('crm:eposta.ozet.kime'), degerler: [ozet.alici] },
    ...(ozet.cc.length > 0 ? [{ ad: t('crm:eposta.ozet.cc'), degerler: ozet.cc }] : []),
    ...(ozet.bcc.length > 0 ? [{ ad: t('crm:eposta.ozet.bcc'), degerler: ozet.bcc }] : []),
    { ad: t('crm:eposta.ozet.marka'), degerler: [ozet.marka] },
    { ad: t('crm:eposta.ozet.konu'), degerler: [ozet.konu || t('crm:eposta.ozet.konuYok')] },
    {
      ad: t('crm:eposta.ozet.dosyalar'),
      degerler: ozet.dosyalar.length > 0 ? ozet.dosyalar : [t('crm:eposta.ozet.dosyaYok')],
    },
    { ad: t('crm:eposta.ozet.yanit'), degerler: [ozet.yanit] },
  ];
  return (
    <dl className={gonderim.ozet} data-parca="gonderim-ozeti">
      {satirlar.map(({ ad, degerler }) => (
        <div key={ad}>
          <dt>{ad}</dt>
          {degerler.map((deger, sira) => (
            <dd key={`${sira}-${deger}`}>{deger}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

/** Gönder düğmesinin yanındaki özet düğmesi. Özet uzun e-postanın her yerinden okunur. */
export function OzetDugmesi({ ozet }: { ozet: Ozet }) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  return (
    <>
      <IkincilDugme onClick={() => setAcik(true)} aria-haspopup="dialog">
        {t('crm:eposta.ozet.ac')}
      </IkincilDugme>
      <ListePenceresi
        acik={acik}
        kapat={() => setAcik(false)}
        baslik={t('crm:eposta.ozet.baslik')}
        genislik="32rem"
        alt={
          <IkincilDugme onClick={() => setAcik(false)}>{t('crm:eposta.ozet.kapat')}</IkincilDugme>
        }
      >
        <GonderimOzeti ozet={ozet} />
      </ListePenceresi>
    </>
  );
}
