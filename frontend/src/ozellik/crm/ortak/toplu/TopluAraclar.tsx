import { Checkbox } from 'antd';
import type { TFunction } from 'i18next';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { ListeIsi } from '@/katalog/ListeDuzeni';
import { CheckSquareIcon, XIcon } from '@/tasarim/simge';
import { sayi } from '@/uygulama/bicim';
import type { ListeDenetimi } from '../liste/useListeDenetimi';
import { useIzinler } from '../useIzinler';
import { hepsiniSecMetni, islemAdi, secildiCumlesi, type TopluIslemAdi } from './islemler';
import { useTopluIslemlerSorgusu } from './sorgular';
import stiller from './toplu.module.css';
import { TopluSonuc } from './TopluSonuc';
import { SECIM_SINIRI, type SecilenKayit, type TopluSecim } from './useTopluSecim';

// Pencere ilk işlemde iner. Listeyi açan herkes bu kodu indirmez.
const TopluPencere = lazy(() => import('./TopluPencere'));

/** Araç satırındaki "Kayıt seçin" düğmesi. Telefonda ve kart listesinde seçim böyle açılır. */
export function topluIsi(t: TFunction, secim: TopluSecim): ListeIsi[] {
  if (!secim.dugmeVar) return [];
  return [
    {
      kod: 'sec',
      etiket: secim.kip ? t('crm:topluIslem.secimiBitir') : t('crm:topluIslem.sec'),
      simge: <CheckSquareIcon aria-hidden size="1.25em" />,
      sayi: 0,
      sayiEtiketi: '',
      basili: secim.kip,
      tikla: secim.kipDegistir,
    },
  ];
}

/** Kartın seçim kutusu. Kartın bağlantısının üstünde durur. Kutuya basmak kaydı açmaz. */
export function SecimKutusu({ secim, kayit }: { secim: TopluSecim; kayit: SecilenKayit }) {
  return (
    <Checkbox
      className={stiller.kutu}
      data-coklu-secim=""
      aria-label={secim.etiket(kayit.ad)}
      checked={secim.seciliMi(kayit.kod)}
      onChange={(olay) => secim.degistir([kayit], olay.target.checked)}
    />
  );
}

/** Toplu işlem çubuğu, penceresi ve son işlemin sonucu. */
export function TopluAraclar({
  secim,
  denetim,
  sorumlular = [],
}: {
  secim: TopluSecim;
  denetim: ListeDenetimi;
  /** Destek taleplerinin atanabildiği kişiler. Öteki listelerde kişileri pencere kendisi okur. */
  sorumlular?: readonly { kod: string; ad: string }[];
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const [islem, setIslem] = useState<TopluIslemAdi | null>(null);
  const [acildi, setAcildi] = useState(false);
  /** Bu ekranda başlayan iş. Pencere kalkınca odak onun sonucuna geçer. */
  const [baslayan, setBaslayan] = useState<string | null>(null);
  const [pencereKalkti, setPencereKalkti] = useState(false);
  const isler = useTopluIslemlerSorgusu(izin.yazabilir);
  const son = isler.data?.find((i) => i.kayit_turu === secim.tur);
  const adet = sayi(secim.sayi);
  const cubukVar = secim.acik && (secim.sayi > 0 || secim.kip);

  function ac(yeni: TopluIslemAdi) {
    setAcildi(true);
    setBaslayan(null);
    setPencereKalkti(false);
    setIslem(yeni);
  }

  return (
    <>
      {son ? (
        <TopluSonuc key={son.kod} is={son} odaklan={pencereKalkti && son.kod === baslayan} />
      ) : null}
      {cubukVar && secim.hepsiSecilir ? (
        <EylemSatiri>
          <IkincilDugme onClick={secim.hepsiniSec}>
            {hepsiniSecMetni(t, secim.tur, sayi(secim.toplam ?? 0))}
          </IkincilDugme>
        </EylemSatiri>
      ) : null}
      {cubukVar ? (
        <section className={stiller.cubuk} aria-label={t('crm:topluIslem.cubuk')}>
          <p className={stiller.sayi} role="status">
            {secim.sayi === 0
              ? t('crm:topluIslem.secinCumlesi')
              : secildiCumlesi(t, secim.tur, adet)}
            {secim.sinirda ? ` ${t('crm:topluIslem.sinir', { sayi: SECIM_SINIRI })}` : ''}
          </p>
          {secim.sayi > 0 ? (
            <EylemSatiri>
              {secim.islemler.map((ad) => (
                <IkincilDugme key={ad} aria-haspopup="dialog" onClick={() => ac(ad)}>
                  {islemAdi(t, secim.tur, ad)}
                </IkincilDugme>
              ))}
            </EylemSatiri>
          ) : null}
          {secim.sayi > 0 ? (
            <IkincilDugme
              yalnizSimge
              className={stiller.birak}
              aria-label={t('crm:topluIslem.birak')}
              title={t('crm:topluIslem.birak')}
              onClick={secim.birak}
              icon={<XIcon aria-hidden size="1.25em" />}
            />
          ) : null}
        </section>
      ) : null}
      {acildi ? (
        <Suspense fallback={null}>
          <TopluPencere
            islem={islem}
            kapat={() => setIslem(null)}
            secim={secim}
            denetim={denetim}
            talepSorumlulari={sorumlular}
            basladi={(is) => setBaslayan(is.kod)}
            kapaninca={() => setPencereKalkti(true)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
