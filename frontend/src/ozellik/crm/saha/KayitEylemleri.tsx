import { Drawer } from 'antd';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isEkle,
  isleriGonder,
  kimlikUret,
  musteriAc,
  useSaha,
  type MusteriKaydi,
} from '@/baglanti/saha';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { BaglantiDurumu } from './Cerceve';
import { Notlar } from './Notlar';
import { RandevuSorulari, useRandevuSorusu } from './Randevu';
import { useHizliKayitSecenekleri, type HizliKayitSecenekleri } from './sorgular';
import { useRandevuSecimi, type RandevuSecimi } from './useRandevuSecimi';
import stiller from './saha.module.css';

function NotParcasi({
  musteri,
  secenek,
  metin,
  metinYaz,
  bitir,
}: {
  musteri: string;
  secenek: HizliKayitSecenekleri;
  metin: string;
  metinYaz: (metin: string) => void;
  bitir: () => void;
}) {
  const { t } = useTranslation();
  const bekleyen = useSaha().isler.some((i) => i.musteri === musteri && i.durum === 'bekliyor');
  const ekle = (yazilan: string) => {
    const temiz = yazilan.trim();
    if (!temiz) return;
    isEkle(musteri, { tur: 'not', metin: temiz });
    void isleriGonder();
  };
  return (
    <div className={stiller.hizliParca}>
      <Notlar
        musteri={musteri}
        hazir={secenek.hazir_notlar}
        metin={metin}
        metinYaz={metinYaz}
        ekle={ekle}
      />
      <BaglantiDurumu bekleyen={bekleyen} not />
      <div className={stiller.parcaAlt}>
        <AnaDugme
          className={stiller.dugme}
          onClick={() => {
            // Alanda yazılı duran not da kaydedilir.
            ekle(metin);
            metinYaz('');
            bitir();
          }}
        >
          {t('saha:aday.tamam')}
        </AnaDugme>
      </div>
    </div>
  );
}

function RandevuParcasi({
  musteri,
  secenek,
  bitir,
}: {
  musteri: string;
  secenek: HizliKayitSecenekleri;
  bitir: () => void;
}) {
  const { t } = useTranslation();
  const [secim, setSecim] = useState<RandevuSecimi>({});
  const model = useRandevuSecimi({ musteri, secim, degistir: setSecim, verildi: bitir });
  return (
    <div className={stiller.hizliParca}>
      <h3 className={stiller.soru}>{useRandevuSorusu(model.soru)}</h3>
      <RandevuSorulari model={model} bugun={secenek.bugun} turler={secenek.randevu_turleri} />
      {model.soru === 'onay' ? (
        <div className={stiller.parcaAlt}>
          <AnaDugme
            className={stiller.dugme}
            loading={model.kaydediliyor}
            onClick={() => void model.kaydet()}
          >
            {t('saha:randevu.kaydet')}
          </AnaDugme>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Kaydın sayfasında iki tek dokunuşluk iş: "Not ekleyin" ve "Randevu verin".
 * Parçalar hızlı kaydın parçalarıdır. Telefonda alttan, masaüstünde yandan açılır.
 */
export function KayitEylemleri({ kayit }: { kayit: MusteriKaydi & { kod: string } }) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const [acik, setAcik] = useState<'not' | 'randevu' | null>(null);
  const [musteri] = useState(kimlikUret);
  // Çekmece yanlışlıkla kapanırsa yazılan not durur.
  const [metin, setMetin] = useState('');
  const secenek = useHizliKayitSecenekleri(acik !== null);
  const { tur, kod, ad } = kayit;

  useEffect(
    () => (acik ? musteriAc(musteri, { tur, kod, ad }) : undefined),
    [acik, musteri, tur, kod, ad],
  );

  const bitir = () => setAcik(null);
  return (
    <div className={stiller.eylemler} data-parca="kayit-eylemleri">
      <IkincilDugme className={stiller.dugme} onClick={() => setAcik('not')}>
        {t('saha:aday.notEkleyin')}
      </IkincilDugme>
      {tur === 'aday' ? (
        <IkincilDugme className={stiller.dugme} onClick={() => setAcik('randevu')}>
          {t('saha:aday.randevuVerin')}
        </IkincilDugme>
      ) : null}
      <Drawer
        open={acik !== null}
        onClose={bitir}
        placement={telefonda ? 'bottom' : 'right'}
        size={telefonda ? 'auto' : 'min(100vw, 30rem)'}
        styles={telefonda ? altSayfaStilleri('icerik') : undefined}
        title={t(acik === 'randevu' ? 'saha:aday.randevuVerin' : 'saha:aday.notEkleyin')}
        destroyOnHidden
      >
        {!secenek.data ? (
          secenek.isError ? (
            <div role="alert" className={stiller.dikey}>
              <p className={stiller.hata}>{t('saha:secenekHatasi')}</p>
              <IkincilDugme className={stiller.dugme} onClick={() => void secenek.refetch()}>
                {t('saha:randevu.tekrar')}
              </IkincilDugme>
            </div>
          ) : (
            <YukleniyorDurumu />
          )
        ) : acik === 'randevu' ? (
          <RandevuParcasi musteri={musteri} secenek={secenek.data} bitir={bitir} />
        ) : (
          <NotParcasi
            musteri={musteri}
            secenek={secenek.data}
            metin={metin}
            metinYaz={setMetin}
            bitir={bitir}
          />
        )}
      </Drawer>
    </div>
  );
}
