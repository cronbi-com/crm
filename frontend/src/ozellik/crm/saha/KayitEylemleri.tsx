import { Drawer } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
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
import type { Eylem } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import {
  ArrowsClockwiseIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  CheckIcon,
  NoteIcon,
} from '@/tasarim/simge';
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
      <div>
        <AnaDugme
          block
          icon={<CheckIcon aria-hidden size={20} />}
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
        <div>
          <AnaDugme
            block
            icon={<CalendarCheckIcon aria-hidden size={20} />}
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
 * Eylemleri üst kart çizer. Pencere hızlı kaydın parçalarını açar: telefonda alttan, masaüstünde yandan.
 */
export function useKayitEylemleri(
  kayit: MusteriKaydi & { kod: string },
  /** Pencere tam kapanınca çalışır. Pencereyi açan düğme kalktıysa sayfa odağı burada taşır. */
  kapaninca?: () => void,
): {
  eylemler: Eylem[];
  pencere: ReactNode;
  /** Pencerede yazılıp eklenmemiş not var mı? Pencere kapansa da not durur, sayfa değişince gider. */
  yarimNot: boolean;
} {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const [acik, setAcik] = useState<'not' | 'randevu' | null>(null);
  const [musteri] = useState(kimlikUret);
  // Çekmece yanlışlıkla kapanırsa yazılan not durur.
  const [metin, setMetin] = useState('');
  const secenek = useHizliKayitSecenekleri(acik !== null);
  const yasam = useKapanincaKaldir(acik !== null, (acildi) => {
    if (!acildi) kapaninca?.();
  });
  const { tur, kod, ad } = kayit;

  useEffect(
    () => (acik ? musteriAc(musteri, { tur, kod, ad }) : undefined),
    [acik, musteri, tur, kod, ad],
  );

  const bitir = () => setAcik(null);
  const eylemler: Eylem[] = [
    {
      kimlik: 'not',
      etiket: t('saha:aday.notEkleyin'),
      kisaEtiket: t('crm:kayit.not'),
      simge: <NoteIcon aria-hidden size="1.25em" />,
      tiklandi: () => setAcik('not'),
    },
  ];
  if (tur === 'aday') {
    eylemler.push({
      kimlik: 'randevu',
      etiket: t('saha:aday.randevuVerin'),
      kisaEtiket: t('crm:kayit.randevu'),
      simge: <CalendarPlusIcon aria-hidden size="1.25em" />,
      tiklandi: () => setAcik('randevu'),
    });
  }
  return {
    eylemler,
    yarimNot: metin.trim() !== '',
    pencere: (
      <Drawer
        open={acik !== null}
        onClose={bitir}
        placement={telefonda ? 'bottom' : 'right'}
        size={telefonda ? 'auto' : 'min(100vw, 30rem)'}
        styles={telefonda ? altSayfaStilleri('icerik') : undefined}
        title={t(acik === 'randevu' ? 'saha:aday.randevuVerin' : 'saha:aday.notEkleyin')}
        {...yasam}
      >
        {!secenek.data ? (
          secenek.isError ? (
            <div role="alert" className={stiller.dikey}>
              <p className={stiller.hata}>{t('saha:secenekHatasi')}</p>
              <IkincilDugme
                icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
                onClick={() => void secenek.refetch()}
              >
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
    ),
  };
}
