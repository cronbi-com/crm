import { Drawer } from 'antd';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import cekmece from '../ortak/crm.module.css';
import stiller from './eposta.module.css';
import { CihazResmi } from './CihazResmi';
import { EpostaCercevesi } from './EpostaCercevesi';
import { CIHAZLAR, ekranOlcusu, sigdirmaOlcegi, type Cihaz, type Yon } from './cihazlar';

/**
 * E-postanın tam ekran önizlemesi. Kullanıcı cihazı ve cihazın yönünü seçer.
 * E-posta seçilen cihazın gerçek genişliğinde çizilir. Ekrana sığmazsa küçültülerek gösterilir.
 */
export function TamEkranOnizleme({
  acik,
  kapat,
  html,
  konu,
}: {
  acik: boolean;
  kapat: () => void;
  html: string;
  konu: string;
}) {
  const { t } = useTranslation();
  const yasam = useKapanincaKaldir(acik);
  const [cihaz, setCihaz] = useState<Cihaz>('telefon');
  const [yon, setYon] = useState<Yon>('dikey');
  const [alan, setAlan] = useState({ en: 0, boy: 0 });
  const [sahne, setSahne] = useState<HTMLDivElement | null>(null);

  /** Sahnenin boş yerini ölçer. Pencere değişince önizleme yeniden sığdırılır. */
  function sahneyiBagla(oge: HTMLDivElement | null) {
    setSahne(oge);
    if (!oge) return undefined;
    const gozlemci = new ResizeObserver(([kayit]) => {
      if (kayit) setAlan({ en: kayit.contentRect.width, boy: kayit.contentRect.height });
    });
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }
  const [bagla] = useState(() => sahneyiBagla);

  const olcu = ekranOlcusu(cihaz, yon);
  const olcek = sahne ? sigdirmaOlcegi(olcu, alan) : 1;
  const olculer = {
    '--eposta-en': `${olcu.en}px`,
    '--eposta-boy': `${olcu.boy}px`,
    '--eposta-olcek': olcek,
  } as CSSProperties;
  const cihazAdlari: Record<Cihaz, string> = {
    telefon: t('crm:eposta.tamEkran.telefon'),
    tablet: t('crm:eposta.tamEkran.tablet'),
    dizustu: t('crm:eposta.tamEkran.dizustu'),
  };

  return (
    <Drawer
      open={acik}
      onClose={kapat}
      placement="bottom"
      size="100%"
      title={t('crm:eposta.tamEkran.baslik')}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      {...yasam}
      classNames={{ close: cekmece.cekmeceKapat, body: stiller.tamEkran }}
    >
      <div className={stiller.cihazSecimi}>
        <SekmeGrubu<Cihaz>
          name="eposta-cihaz"
          aria-label={t('crm:eposta.tamEkran.cihaz')}
          value={cihaz}
          onChange={setCihaz}
          options={(Object.keys(CIHAZLAR) as Cihaz[]).map((ad) => ({
            value: ad,
            label: <CihazResmi cihaz={ad} ad={cihazAdlari[ad]} />,
            title: cihazAdlari[ad],
          }))}
        />
        {CIHAZLAR[cihaz].doner ? (
          <SekmeGrubu<Yon>
            name="eposta-yon"
            aria-label={t('crm:eposta.tamEkran.yon')}
            value={yon}
            onChange={setYon}
            options={[
              {
                value: 'dikey',
                label: <CihazResmi cihaz={cihaz} yon="dikey" ad={t('crm:eposta.tamEkran.dikey')} />,
                title: t('crm:eposta.tamEkran.dikey'),
              },
              {
                value: 'yatay',
                label: <CihazResmi cihaz={cihaz} yon="yatay" ad={t('crm:eposta.tamEkran.yatay')} />,
                title: t('crm:eposta.tamEkran.yatay'),
              },
            ]}
          />
        ) : (
          <p className={cekmece.ikincilCumle}>{t('crm:eposta.tamEkran.dizustuYonu')}</p>
        )}
      </div>
      <p className={stiller.tamEkranKonusu}>{t('crm:eposta.konu', { konu })}</p>
      {sahne && olcu.en * olcek > alan.en + 1 ? (
        <p className={cekmece.ikincilCumle}>{t('crm:eposta.tamEkran.kaydirin')}</p>
      ) : null}
      {/* Sığmayan cihaz bu alanın içinde kayar. Klavye kullanan kişi alana gelir ve oklarla kaydırır. */}
      <div
        ref={bagla}
        className={stiller.sahne}
        style={olculer}
        role="region"
        aria-label={t('crm:eposta.tamEkran.sahne')}
        tabIndex={0}
      >
        <div className={stiller.cihazYeri}>
          <div className={stiller.cihaz} data-cihaz={cihaz}>
            <EpostaCercevesi
              html={html}
              etiket={t('crm:eposta.onizlemeCercevesi')}
              tamBoy={false}
            />
          </div>
        </div>
      </div>
    </Drawer>
  );
}
