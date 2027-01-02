/** Aday sayfasının yan bilgisi. Her adımda yalnız o işe yarayan konular durur. Sütun hiçbir adımda kalkmaz. */
import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PhoneIcon } from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import crm from '../ortak/crm.module.css';
import {
  AcikGorevlerYani,
  ayniSoz,
  KisaBilgilerYani,
  SonNotlarYani,
} from '../ortak/adimli/AdimParcalari';
import { isZamaniCumlesi, telefonBaglantisi } from '../ortak/model';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import type { Aday } from '../sorgular';
import stiller from '../ortak/adimli/AdimParcalari.module.css';
import { kaynakAdi } from './AdayBilgileri';
import { sonDenemeler } from './sonIslemler';
import type { AdayModeli } from './useAday';

/** Yan sütunda en çok bu kadar deneme yazar. Hepsi "Geçmiş" satırındadır. */
const DENEME_SAYISI = 4;

/** 1. adım: müşteri nerede, nereden geldi, başka kim aranabilir? */
export function AramaYani({
  aday,
  model,
  aramaBasladi,
}: {
  aday: Aday;
  model: AdayModeli;
  aramaBasladi: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const bilgiler = [
    { etiket: t('crm:alan.isMerkezi'), deger: aday.is_merkezi },
    { etiket: t('crm:alan.ilce'), deger: aday.ilce },
    { etiket: t('crm:aday.bilgi.kaynak'), deger: kaynakAdi(t, aday.kaynak) },
    { etiket: t('crm:alan.kaynakEtiketi'), deger: aday.etiket },
  ].filter((b) => b.deger);
  const oteki = model.aramayin
    ? []
    : model.kisiler.flatMap((kisi) => {
        const numara = kisi.ana ? null : telefonBaglantisi(kisi.arama_telefonu);
        return numara ? [{ ...kisi, numara }] : [];
      });
  return (
    <>
      <Bolum baslik={t('crm:akis.yeri')}>
        <Bilgiler bilgiler={bilgiler} />
      </Bolum>
      {oteki.length > 0 ? (
        <Bolum baslik={t('crm:akis.otekiKisiler')}>
          <ul className={stiller.olaylar}>
            {oteki.map((kisi) => (
              <li key={kisi.kod ?? kisi.ad}>
                <span className={crm.cumle}>{kisi.ad}</span>
                {kisi.unvan ? <span className={crm.ikincilCumle}>{kisi.unvan}</span> : null}
                <IkincilDugme
                  href={kisi.numara}
                  icon={<PhoneIcon aria-hidden size="1.25em" />}
                  aria-label={t('crm:kart.eylemAdi', { eylem: t('crm:kart.arayin'), ad: kisi.ad })}
                  {...(aramaBasladi ? { onClick: aramaBasladi } : {})}
                >
                  {t('crm:kart.arayin')}
                </IkincilDugme>
              </li>
            ))}
          </ul>
        </Bolum>
      ) : null}
    </>
  );
}

/** Adayın ihtiyacı ve kurumu. Kurumun adı adayın adıyla aynıysa yazmaz. */
const musteriBilgileri = (t: TFunction, aday: Aday) => [
  { etiket: t('crm:alan.ihtiyac'), deger: aday.ihtiyac },
  {
    etiket: t('crm:alan.kurum'),
    deger: ayniSoz(aday.kurum_adi, aday.ad) ? null : aday.kurum_adi,
  },
];

/** 2. adım: bu müşteri daha önce ne zaman arandı, ne oldu? Deneme yoksa aramanın nedeni yazar. */
export function DenemeYani({ aday, model }: { aday: Aday; model: AdayModeli }) {
  const { t } = useTranslation();
  const denemeler = sonDenemeler(model.hareketler, model.takipOnerileri).slice(0, DENEME_SAYISI);
  if (denemeler.length === 0) {
    const is = aday.siradaki_is
      ? `${aday.siradaki_is} ${isZamaniCumlesi(t, aday.siradaki_is_zamani, aday.siradaki_is_tarihi)}`
      : null;
    return (
      <KisaBilgilerYani
        baslik={t('crm:akis.aramaNedeni')}
        bilgiler={[{ etiket: t('crm:akis.siradakiIs'), deger: is }, ...musteriBilgileri(t, aday)]}
        bos={t('crm:akis.denemeYok')}
      />
    );
  }
  return (
    <Bolum baslik={t('crm:akis.sonDenemeler')}>
      <ul className={stiller.olaylar}>
        {denemeler.map((h) => (
          <li key={h.kod}>
            <span className={crm.cumle}>{h.cumle}</span>
            <span className={crm.ikincilCumle}>{tarih(h.tarih)}</span>
          </li>
        ))}
      </ul>
    </Bolum>
  );
}

/** 3. adım: son notlar ve açık görevler. Yalnız bilgi verir, işlemleri "Gerekirse bakın" satırlarındadır. */
export function NotYani({ aday, model }: { aday: Aday; model: AdayModeli }) {
  const { t } = useTranslation();
  if (model.notlar.length === 0 && !model.gorevler.some((g) => g.durum === 'acik')) {
    return (
      <KisaBilgilerYani
        baslik={t('crm:akis.musteri')}
        bilgiler={musteriBilgileri(t, aday)}
        bos={t('crm:akis.bilgiYok')}
      />
    );
  }
  return (
    <>
      <SonNotlarYani notlar={model.notlar} />
      <AcikGorevlerYani gorevler={model.gorevler} />
    </>
  );
}

/** 4. adım: bu müşteriye kim bakıyor, e-posta gitti mi, fırsatı var mı? */
export function SonrasiYani({
  temsilci,
  eposta,
  firsat,
}: {
  /** Satış temsilcisinin seçim bölümü ya da adı. */
  temsilci: ReactNode;
  eposta: string | null;
  firsat: AdayModeli['donusenFirsat'];
}) {
  const { t } = useTranslation();
  return (
    <>
      {temsilci}
      {eposta ? (
        <Bolum baslik={t('crm:akis.tanitimEpostasi')}>
          <p className={crm.cumle}>{eposta}</p>
        </Bolum>
      ) : null}
      {firsat?.kod ? (
        <Bolum baslik={t('crm:durumGrubu.adim.firsat')}>
          <Link to={`/crm/firsatlar/${firsat.kod}`} className={crm.kayitBaglantisi}>
            {t('crm:aday.firsatiAcin', { ad: firsat.ad ?? firsat.kod })}
          </Link>
        </Bolum>
      ) : null}
    </>
  );
}
