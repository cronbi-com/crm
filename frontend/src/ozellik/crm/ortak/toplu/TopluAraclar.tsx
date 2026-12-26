import { Checkbox } from 'antd';
import type { TFunction } from 'i18next';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { ListeIsi } from '@/katalog/ListeDuzeni';
import { CheckSquareIcon, XIcon } from '@/tasarim/simge';
import { sayi } from '@/uygulama/bicim';
import type { ListeDenetimi } from '../liste/useListeDenetimi';
import { useIzinler } from '../useIzinler';
import { useTopluIslemlerSorgusu, type TopluIslem } from './sorgular';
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
  /** Destek taleplerinin atanabildiği kişiler. Liste boşsa kullanıcı talep atayamaz. */
  sorumlular?: readonly { kod: string; ad: string }[];
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const [islem, setIslem] = useState<TopluIslem['islem'] | null>(null);
  const [acildi, setAcildi] = useState(false);
  const isler = useTopluIslemlerSorgusu(izin.yazabilir);
  const son = isler.data?.find((i) => i.kayit_turu === secim.tur);
  const aday = secim.tur === 'aday';
  const adet = sayi(secim.sayi);
  const toplam = sayi(secim.toplam ?? 0);
  const hepsiniSec = {
    aday: t('crm:topluIslem.hepsiniSec.aday', { sayi: toplam }),
    firsat: t('crm:topluIslem.hepsiniSec.firsat', { sayi: toplam }),
    talep: t('crm:topluIslem.hepsiniSec.talep', { sayi: toplam }),
  };
  const secildi = {
    aday: t('crm:topluIslem.secildi.aday', { sayi: adet }),
    firsat: t('crm:topluIslem.secildi.firsat', { sayi: adet }),
    talep: t('crm:topluIslem.secildi.talep', { sayi: adet }),
  };
  const cubukVar = secim.acik && (secim.sayi > 0 || secim.kip);

  function ac(yeni: TopluIslem['islem']) {
    setAcildi(true);
    setIslem(yeni);
  }

  return (
    <>
      {son ? <TopluSonuc key={son.kod} is={son} /> : null}
      {cubukVar && secim.hepsiSecilir ? (
        <button type="button" className={stiller.metinDugme} onClick={secim.hepsiniSec}>
          {hepsiniSec[secim.tur]}
        </button>
      ) : null}
      {cubukVar ? (
        <section className={stiller.cubuk} aria-label={t('crm:topluIslem.cubuk')}>
          <p className={stiller.sayi} role="status">
            {secim.sayi === 0 ? t('crm:topluIslem.secinCumlesi') : secildi[secim.tur]}
            {secim.sinirda ? ` ${t('crm:topluIslem.sinir', { sayi: SECIM_SINIRI })}` : ''}
          </p>
          {secim.sayi > 0 ? (
            <div className={stiller.eylemler}>
              {aday && izin.sorumluAtayabilir ? (
                <IkincilDugme aria-haspopup="dialog" onClick={() => ac('devret')}>
                  {t('crm:topluIslem.devret')}
                </IkincilDugme>
              ) : null}
              {aday ? (
                <IkincilDugme aria-haspopup="dialog" onClick={() => ac('durum')}>
                  {t('crm:topluIslem.durum')}
                </IkincilDugme>
              ) : null}
              {secim.tur === 'firsat' ? (
                <IkincilDugme aria-haspopup="dialog" onClick={() => ac('asama')}>
                  {t('crm:topluIslem.asama')}
                </IkincilDugme>
              ) : null}
              {secim.tur === 'talep' && sorumlular.length > 0 ? (
                <IkincilDugme aria-haspopup="dialog" onClick={() => ac('devret')}>
                  {t('crm:topluIslem.sorumlu')}
                </IkincilDugme>
              ) : null}
            </div>
          ) : null}
          {secim.sayi > 0 ? (
            <button
              type="button"
              className={stiller.birak}
              aria-label={t('crm:topluIslem.birak')}
              title={t('crm:topluIslem.birak')}
              onClick={secim.birak}
            >
              <XIcon aria-hidden size="1.25em" />
            </button>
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
          />
        </Suspense>
      ) : null}
    </>
  );
}
