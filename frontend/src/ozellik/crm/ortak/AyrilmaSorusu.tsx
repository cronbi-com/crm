import { useBlocker } from '@tanstack/react-router';
import { use, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useYerlesimiKoru } from '@/uygulama/hooks/useYerlesim';
import crm from './crm.module.css';
import { kayitHatasiniGoster } from './KayitDurumu';
import { Pencere } from './silme/SilmeYuzeyi';
import silme from './silme/silme.module.css';
import type { KayitHali } from './useKayitHali';
import { YarimIsBaglami, type Yer } from './yarimIs';

/** Telefon ve e-posta programı sayfayı kapatmaz. Tarayıcı yine de `beforeunload` gönderebilir. */
const DIS_PROGRAM = 'a[href^="tel:"], a[href^="mailto:"]';
const DIS_PROGRAM_PAYI = 1_000;

/** Sekme kapanırken ya da sayfa yenilenirken tarayıcı kendi sorusunu sorar. */
function useSekmeKapanisi(yarim: boolean) {
  useEffect(() => {
    if (!yarim) return undefined;
    let disProgram = 0;
    const tiklandi = (olay: MouseEvent) => {
      if (olay.target instanceof Element && olay.target.closest(DIS_PROGRAM)) {
        disProgram = performance.now() + DIS_PROGRAM_PAYI;
      }
    };
    const kapanis = (olay: BeforeUnloadEvent) => {
      if (performance.now() > disProgram) olay.preventDefault();
    };
    window.addEventListener('click', tiklandi, true);
    window.addEventListener('beforeunload', kapanis);
    return () => {
      window.removeEventListener('click', tiklandi, true);
      window.removeEventListener('beforeunload', kapanis);
    };
  }, [yarim]);
}

const sayfadaKalir = (_kod: string, simdiki: Yer, sonraki: Yer) =>
  simdiki.pathname === sonraki.pathname;

/** Pencerenin kapanışı. Adres değişmez, o yüzden pencere soruyu kendisi ister. */
export interface SorulanKapanis {
  soruluyor: boolean;
  kal: () => void;
  cik: () => void;
}

/**
 * Yarım işi olan pencerenin kapanışı. Düğme, çarpı, Escape ve dışarı basma bu tek yoldan geçer.
 * Yarım iş yoksa pencere sorusuz kapanır.
 */
export function useSorarakKapat(
  kapat: () => void,
  yarim: boolean,
): { kapat: () => void; kapanis: SorulanKapanis } {
  const [soruluyor, setSoruluyor] = useState(false);
  return {
    kapat: () => (yarim ? setSoruluyor(true) : kapat()),
    kapanis: {
      soruluyor,
      kal: () => setSoruluyor(false),
      cik: () => {
        setSoruluyor(false);
        kapat();
      },
    },
  };
}

/**
 * Kaydedilmemiş yazı ya da seçim varken sayfadan çıkan kişiye sorar. Pencere silme penceresiyle aynıdır.
 * Yazı ekranda kalıyorsa sormaz. Yazının ne zaman kaldığını onu taşıyan yüzey söyler (`yarimIs.ts`).
 * Kayıt sürüyorsa da sorar. Kişi beklerse onu yalnız olan kayıt çıkarır. Olmayan ya da yapılmayan kayıtta
 * soru kapanır, kişi kalır ve nedenini okur. Yarım yazı da varsa soru ikisini birden söyler.
 * Kişi beklemeden de çıkabilir. Cevabı hiç gelmeyen kayıt onu ekranda tutmaz.
 */
export function AyrilmaSorusu({
  kod,
  yarim,
  kayit = null,
  yaziGider = false,
  sorulunca,
  kalirMi,
  kapanis,
}: {
  /** Yazının ait olduğu kayıt. */
  kod: string;
  /** Kaydedilmemiş yazı ya da seçim var mı? Kaydı süren yazı sayılmaz. */
  yarim: boolean;
  /** Yüzeydeki bütün yazmaların ortak hâli. */
  kayit?: KayitHali;
  /** Süren kaydın yazısı yalnız bu ekranda mı durur? O zaman kayıt olmazsa çıkan kişinin yazısı silinir. */
  yaziGider?: boolean;
  /** Kişi başka yere gitmek istedi. Kayıttan sonra yapılacak iş burada bırakılır. */
  sorulunca?: () => void;
  /** Verilmezse taşıyan yüzeyin kuralı, o da yoksa kayıt sayfasının kuralı geçerlidir. */
  kalirMi?: (kod: string, simdiki: Yer, sonraki: Yer) => boolean;
  /** Yazı bir penceredeyse pencerenin kapanışı. */
  kapanis?: SorulanKapanis;
}) {
  const { t } = useTranslation();
  const yuzey = use(YarimIsBaglami);
  const suruyor = kayit === 'suruyor';
  const tutulur = yarim || suruyor;
  const kural = kalirMi ?? yuzey?.kalirMi ?? sayfadaKalir;
  const engel = useBlocker({
    shouldBlockFn: ({ current, next }) => !kural(kod, current, next),
    disabled: !tutulur,
    enableBeforeUnload: false,
    withResolver: true,
  });
  const bildir = yuzey?.bildir;
  useEffect(() => {
    if (!tutulur || !bildir) return undefined;
    bildir(kod, true);
    return () => bildir(kod, false);
  }, [bildir, kod, tutulur]);
  // Ekran dönünce ya da daralınca kabuk değişmez. Kabuk değişseydi yazı da giderdi.
  useYerlesimiKoru(tutulur);
  useSekmeKapanisi(tutulur);
  const gidiyor = engel.status === 'blocked';
  const soruyor = gidiyor || kapanis?.soruluyor === true;
  const kal = () => (gidiyor ? engel.reset?.() : kapanis?.kal());
  const cik = () => (gidiyor ? engel.proceed?.() : kapanis?.cik());
  // Pencere ilk soruda kurulur. Sonra kapanış hareketi bitene kadar durur.
  const [soruldu, setSoruldu] = useState(false);
  if (soruyor && !soruldu) setSoruldu(true);
  // Kapanış hareketi sürerken yazı değişmez.
  const yazilan = {
    pencerede: !gidiyor,
    suruyor,
    yarim,
    yaziGider,
    kayit,
  };
  const [gorunen, setGorunen] = useState(yazilan);
  const degisti =
    gorunen.pencerede !== yazilan.pencerede ||
    gorunen.suruyor !== suruyor ||
    gorunen.yarim !== yarim ||
    gorunen.yaziGider !== yaziGider ||
    gorunen.kayit !== kayit;
  if (soruyor && tutulur && degisti) setGorunen(yazilan);
  useEffect(() => {
    if (soruyor) sorulunca?.();
    // Yalnız soru açılınca çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soruyor]);
  // Kişi süren kaydı bekledi. Çıkışı yalnız kaydın sonucu belirler, yazının ekrandan kalkması değil.
  const bekledi = useRef(false);
  useEffect(() => {
    if (!soruyor) bekledi.current = false;
    else if (suruyor) bekledi.current = true;
    else if (!bekledi.current) return;
    else if (kayit !== 'oldu') kal();
    else if (!yarim) cik();
  });
  if (!soruldu) return null;
  const { pencerede } = gorunen;
  let metin = pencerede ? t('crm:ayrilma.pencereSoru') : t('crm:ayrilma.soru');
  if (gorunen.suruyor && gorunen.yarim) metin = t('crm:ayrilma.surenVeYarim');
  else if (gorunen.suruyor) {
    metin = pencerede ? t('crm:ayrilma.pencereSurenSoru') : t('crm:ayrilma.surenSoru');
  } else if (gorunen.kayit === 'olmadi') metin = `${t('crm:ayrilma.olmadi')} ${metin}`;
  else if (gorunen.kayit === 'bilinmiyor') metin = `${t('crm:ayrilma.cevapGelmedi')} ${metin}`;
  if (gorunen.suruyor && gorunen.yaziGider) metin = `${metin} ${t('crm:ayrilma.yaziGider')}`;
  let cikis = pencerede ? t('crm:ayrilma.pencereCik') : t('crm:ayrilma.cik');
  if (gorunen.suruyor) cikis = t('crm:ayrilma.beklemedenCik');
  return (
    <Pencere
      acik={soruyor}
      kapat={kal}
      // Beklenen kayıt olmadıysa kişi kapanan sorunun altında nedeni okur.
      kapandi={kayitHatasiniGoster}
      baslik={gorunen.suruyor ? t('crm:ayrilma.surenBaslik') : t('crm:ayrilma.baslik')}
      altAlan={
        <div className={crm.cekmeceAlti}>
          <div className={silme.kararlar}>
            <IkincilDugme onClick={cik}>{cikis}</IkincilDugme>
            <AnaDugme onClick={kal}>
              {pencerede ? t('crm:ayrilma.pencereKal') : t('crm:ayrilma.kal')}
            </AnaDugme>
          </div>
        </div>
      }
    >
      <p className={silme.soru} role="status">
        {metin}
      </p>
    </Pencere>
  );
}
