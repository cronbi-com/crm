import { useEffect, useRef, useState, type RefObject } from 'react';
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
  /** Sayfada birden çok kart düğmesi var. Ekran okuyucu kişinin adını da okur. */
  adiyla?: boolean;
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
  adiyla = simge,
  model,
  dugme,
  acikDegisti,
}: AcOzellikleri) {
  const { t } = useTranslation();
  const { cizilir, ac, pencere } = useKartPenceresi(yer, {
    dugme,
    kapaninca: () => acikDegisti?.(false),
  });

  // Ekran değiştiğinde pencere düğmeye basılmadan da açılır. Dosya iznini yine sorgulayın.
  useEffect(() => {
    if (pencere.acik) acikDegisti?.(true);
  }, [acikDegisti, pencere.acik]);

  if (kartlar.length === 0 && !cizilir) return null;
  return (
    <>
      {kartlar.length > 0 ? (
        <IkincilDugme
          ref={dugme}
          yalnizSimge={simge}
          className={simge ? stiller.satirda : undefined}
          icon={<IdentificationCardIcon aria-hidden size={simge ? 24 : 20} />}
          aria-label={adiyla ? t('kartvizit:acAdi', { ad }) : undefined}
          aria-haspopup="dialog"
          data-eylem="kartvizit"
          onClick={(olay) => ac(olay.currentTarget)}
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
export function KayitKartDugmesi(ozellikler: KayitKartOzellikleri) {
  return CRM_KIPI ? null : <KayitKarti {...ozellikler} />;
}

interface KayitKartOzellikleri {
  kayit: KartKaydi;
  ad: string;
  kartlar: SunucuKartlari;
  /** Kişi satırında verilir: kişinin kodu ya da "ana". `null` ise yeni kart eklenmez. */
  kisi?: string | null;
}

function KayitKarti({ kayit, ad, kartlar: gelen, kisi }: KayitKartOzellikleri) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const model = useKartvizitler(kayit, acik);
  const dugme = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  const kartlar = sunucuKartlari(gelen);
  const satirda = kisi !== undefined;
  // Kişisi yazılmamış kartların yeri ilk kartla ayrılır. Kart silinse de yer değişmez.
  const [yer] = useState(() => kisi ?? gelen?.[0]?.kimlik ?? 'yeni');
  const eklenir = kartlar.length === 0 && model.yazabilir && kisi !== null;
  return (
    <div className={stiller.kayit} data-parca="kartvizit" data-satirda={satirda || undefined}>
      <KartAcDugmesi
        yer={satirda ? `${kayit.kod}-${yer}` : kayit.kod}
        ad={ad}
        adiyla={satirda}
        kartlar={kartlar}
        model={model}
        dugme={dugme}
        acikDegisti={setAcik}
      />
      {eklenir ? (
        <FotografSecici
          ref={dugme}
          kamera
          icon={<CameraIcon aria-hidden size={20} />}
          bekliyor={model.bekliyor}
          secildi={([dosya]) => dosya && void model.ekle(dosya, kisi ?? 'ana')}
          aria-label={satirda ? t('kartvizit:ekleAdi', { ad }) : undefined}
        >
          {t('kartvizit:ekle')}
        </FotografSecici>
      ) : null}
      {eklenir && !satirda ? <p className={stiller.cumle}>{t('kartvizit:saklama')}</p> : null}
      {acik ? null : (
        <p role="status" className={stiller.cumle}>
          {model.hata ?? model.sonuc}
        </p>
      )}
    </div>
  );
}
