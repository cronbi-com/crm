import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { CameraIcon, IdentificationCardIcon } from '@/tasarim/simge';
import type { Sema } from '@/baglanti/api';
import { FotografSecici } from './FotografSecici';
import { sunucuKartlari, type Kart } from './kart';
import { KartPenceresi } from './KartPenceresi';
import stiller from './kartvizit.module.css';
import { useKartPenceresi } from './useKartPenceresi';
import { useKartvizitler, type KartKaydi, type KartvizitModeli } from './useKartvizitler';

interface AcOzellikleri {
  /** Sayfadaki yeri ve kaydı anlatan tek ad. Adresin sonuna yazılır. */
  yer: string;
  /** Müşterinin adı. */
  ad: string;
  kartlar: readonly Kart[];
  /** Listede yalnız simge çizilir. Düğmenin adını ekran okuyucu yine okur. */
  simge?: boolean;
  model?: KartvizitModeli;
  dugme?: RefObject<HTMLButtonElement | HTMLAnchorElement | null>;
  acikDegisti?: (acik: boolean) => void;
}

/** "Kartviziti açın" düğmesi ve açtığı tam ekran pencere. Tek dokunuş yeter. */
export function KartAcDugmesi({
  yer,
  ad,
  kartlar,
  simge = false,
  model,
  dugme,
  acikDegisti,
}: AcOzellikleri) {
  const { t } = useTranslation();
  const { cizilir, ac, pencere } = useKartPenceresi(yer, {
    dugme,
    kapaninca: () => acikDegisti?.(false),
  });

  if (kartlar.length === 0 && !cizilir) return null;
  return (
    <>
      {kartlar.length > 0 ? (
        <IkincilDugme
          ref={dugme}
          className={simge ? stiller.simge : stiller.dugme}
          icon={<IdentificationCardIcon aria-hidden size={simge ? 24 : 20} />}
          aria-label={simge ? t('kartvizit:acAdi', { ad }) : undefined}
          aria-haspopup="dialog"
          data-eylem="kartvizit"
          onClick={(olay) => {
            acikDegisti?.(true);
            ac(olay.currentTarget);
          }}
        >
          {simge ? null : t('kartvizit:ac')}
        </IkincilDugme>
      ) : null}
      {cizilir ? (
        <KartPenceresi
          {...pencere}
          ad={ad}
          kartlar={kartlar}
          donus={t(simge ? 'kartvizit:listeyeDonun' : 'kartvizit:kaydaDonun')}
          model={model}
        />
      ) : null}
    </>
  );
}

type SunucuKartlari = readonly Sema<'CrmKartvizit'>[] | undefined;

/** Listedeki satırın düğmesi. Kartın kodu satırla gelir, satır başına istek atılmaz. */
export function SatirKartDugmesi({
  kod,
  ad,
  kartlar,
}: {
  kod: string;
  ad: string;
  kartlar: SunucuKartlari;
}) {
  if (CRM_KIPI || !kartlar?.length) return null;
  return <KartAcDugmesi yer={`liste-${kod}`} ad={ad} kartlar={sunucuKartlari(kartlar)} simge />;
}

/** Kayıt sayfasının düğmesi. Kart yoksa ve kişi yazabiliyorsa "Kartvizit ekleyin" çizilir. */
export function KayitKartDugmesi(ozellikler: {
  kayit: KartKaydi;
  ad: string;
  kartlar: SunucuKartlari;
}) {
  return CRM_KIPI ? null : <KayitKarti {...ozellikler} />;
}

function KayitKarti({
  kayit,
  ad,
  kartlar: gelen,
}: {
  kayit: KartKaydi;
  ad: string;
  kartlar: SunucuKartlari;
}) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const model = useKartvizitler(kayit, acik);
  const dugme = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  const kartlar = sunucuKartlari(gelen);
  const eklenir = kartlar.length === 0 && model.yazabilir;
  return (
    <div className={stiller.kayit} data-parca="kartvizit">
      <KartAcDugmesi
        yer={kayit.kod}
        ad={ad}
        kartlar={kartlar}
        model={model}
        dugme={dugme}
        acikDegisti={setAcik}
      />
      {eklenir ? (
        <FotografSecici
          ref={dugme}
          className={stiller.dugme}
          kamera
          icon={<CameraIcon aria-hidden size={20} />}
          bekliyor={model.bekliyor}
          secildi={([dosya]) => dosya && void model.ekle(dosya, 'ana')}
        >
          {t('kartvizit:ekle')}
        </FotografSecici>
      ) : null}
      {eklenir ? <p className={stiller.cumle}>{t('kartvizit:saklama')}</p> : null}
      {acik ? null : (
        <p role="status" className={stiller.cumle}>
          {model.hata ?? model.sonuc}
        </p>
      )}
    </div>
  );
}
