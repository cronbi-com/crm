/**
 * Aday sayfasının dört adımı. Sıra işin sırasıdır: arayın, sonucu seçin, notu yazın, sonraki işi seçin.
 * Her adım yalnız kendi işini çizer. Taslak adımların üstünde durur, adım değişince kaybolmaz.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { EnvelopeSimpleIcon } from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import {
  ayniSoz,
  BitisDugmesi,
  KaydedilmediUyarisi,
  KisaBilgiler,
  SiradakiIs,
  type Bitis,
} from '../ortak/adimli/AdimParcalari';
import { IsSecenekleri, type IsSecenegi } from '../ortak/adimli/IsSecenekleri';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import crm from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { kisalt } from '../ortak/model';
import { AraDugmesi } from '../ortak/parcalar';
import type { Aday } from '../sorgular';
import { DurumSecici, GeriAlinmazUyarisi } from './DurumSecici';
import { NotVeTakip, odakKalsin, SonucEylemleri, SonucKabi } from './GorusmeSonucu';
import { sonIslemler } from './sonIslemler';
import type { AdayModeli } from './useAday';
import type { GorusmeSonucuModeli } from './useGorusmeSonucu';

/** E-posta yolu. CRM'in kendi sayfası uygulamada açılır. Öteki adres e-posta programını açan bağlantıdır. */
export type EpostaYolu = { ad: string } & ({ onClick: () => void } | { href: string });

/** İlk adımdaki notun en uzun hâli. Notun tamamı not listesindedir. */
const NOT_ONIZLEME = 120;

/** Adayın aranmama nedeni. Aranabiliyorsa boştur. */
export type AranmamaNedeni = 'aramayin' | 'donustu' | 'kapali' | 'numarasiz' | null;

export function aranmamaNedeni(model: AdayModeli): AranmamaNedeni {
  if (model.aramayin) return 'aramayin';
  if (model.donustu) return 'donustu';
  if (!model.suruyor) return 'kapali';
  return model.telefon === null ? 'numarasiz' : null;
}

/** 1. adım: neden arıyorum, son ne oldu? */
export function AramaAdimi({
  aday,
  model,
  neden,
  isBaslikta,
  aramaBasladi,
  sonucaGec,
  eposta,
  bitis,
  children,
}: {
  aday: Aday;
  model: AdayModeli;
  neden: AranmamaNedeni;
  /** Sıradaki işin adı başlıkta yazıyorsa doğrudur. */
  isBaslikta: boolean;
  aramaBasladi: (() => void) | undefined;
  /** Sonuç yazamayan kişide yoktur. */
  sonucaGec: (() => void) | null;
  /** Adayın e-postası yoksa ya da yazılamıyorsa boştur. */
  eposta: EpostaYolu | null;
  bitis: Bitis | null;
  /** Aranmama nedeninin ayrıntısı, izin bilgisi ve silme engeli. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [sonOlay] = sonIslemler(model.hareketler, model.takipOnerileri);
  const sonNot = model.notlar.at(-1);
  const kurum = ayniSoz(aday.kurum_adi, aday.ad) ? '' : aday.kurum_adi;
  let sonIs = t('crm:aday.sonIslemYok');
  if (sonOlay) sonIs = `${sonOlay.cumle} ${tarih(sonOlay.tarih)}`;
  else if (aday.son_temas_tarihi) {
    sonIs = t('crm:aday.sonIslemGorusme', { tarih: tarih(aday.son_temas_tarihi) });
  }

  let ana: ReactNode = bitis ? <BitisDugmesi bitis={bitis} /> : null;
  // Numarası olmayan adaya e-posta yazılır. E-posta yoksa yol sıradaki adaydır.
  const epostaOnce = neden === 'numarasiz' && eposta !== null;
  const { ad: epostaAdi, ...epostaYolu } = eposta ?? { ad: '' };
  if (neden === null && model.telefon !== null) {
    ana = <AraDugmesi adres={model.telefon} etiket={t('crm:aday.ara')} tiklandi={aramaBasladi} />;
  } else if (epostaOnce) {
    ana = (
      <SabitAnaEylem>
        <AnaDugme icon={<EnvelopeSimpleIcon aria-hidden size="1.25em" />} {...epostaYolu}>
          {epostaAdi}
        </AnaDugme>
      </SabitAnaEylem>
    );
  }

  return (
    <>
      {children}
      {model.suruyor && !model.aramayin ? (
        <SiradakiIs
          is={aday.siradaki_is}
          zaman={aday.siradaki_is_zamani}
          gun={aday.siradaki_is_tarihi}
          baslikta={isBaslikta}
        />
      ) : null}
      <KisaBilgiler
        parca="son-gorusme"
        bilgiler={[
          { etiket: t('crm:aday.sonIslem'), deger: sonIs },
          {
            etiket: t('crm:aday.sonNot'),
            deger: sonNot ? kisalt(sonNot.metin, NOT_ONIZLEME) : null,
          },
          { etiket: t('crm:alan.kurum'), deger: kurum },
          { etiket: t('crm:alan.ihtiyac'), deger: aday.ihtiyac },
        ]}
      />
      <EylemSatiri>
        {ana}
        {sonucaGec ? (
          <IkincilDugme onClick={sonucaGec}>{t('crm:akis.sonucaGecin')}</IkincilDugme>
        ) : null}
        {!sonucaGec && eposta && !epostaOnce ? (
          <IkincilDugme icon={<EnvelopeSimpleIcon aria-hidden size="1.25em" />} {...epostaYolu}>
            {epostaAdi}
          </IkincilDugme>
        ) : null}
      </EylemSatiri>
    </>
  );
}

/** Kaydın gidişini adımlara bağlayan işler. Sayfa verir. */
export interface KayitYollari {
  /** Kaydeder ve 4. adıma geçer. */
  kaydet: () => void;
  /** Kaydeder ve sıradaki adaya geçer. Sıradaki aday yoksa boştur. */
  kaydetVeGec: (() => void) | null;
}

/** 2. adım: yalnız sonuç. Konuşulmayan sonuç burada kaydedilir, konuşulan sonuç nota geçer. */
export function SonucAdimi({
  aday,
  model,
  yollar,
  notaGec,
}: {
  aday: Aday;
  model: GorusmeSonucuModeli;
  yollar: KayitYollari;
  notaGec: () => void;
}) {
  const { t } = useTranslation();
  const { durum } = model;
  const secildi = durum.secilen !== null;
  const secilir = durum.hazir && !durum.kilitli;
  const burada = model.konusulmadi;

  function devam() {
    if (secilir && !secildi) model.sonucIste();
    else notaGec();
  }
  const ana = burada
    ? {
        ad: yollar.kaydetVeGec ? t('crm:gorusmeSonucu.kaydetVeGec') : t('crm:gorusmeSonucu.kaydet'),
        bas: yollar.kaydetVeGec ?? yollar.kaydet,
        bekliyor: model.bekliyor,
      }
    : { ad: t('crm:akis.devam'), bas: devam };

  return (
    <SonucKabi model={model}>
      {durum.hazir ? (
        <DurumSecici
          aday={aday}
          model={durum}
          bekliyor={model.bekliyor}
          hazirGunler={model.hazirGunler}
          yalin
          sonuc={
            burada && model.takip ? t('crm:akis.takipOlur', { tarih: tarih(model.takip) }) : null
          }
        />
      ) : (
        <p className={crm.cumle}>{t('crm:akis.sonucGelmedi')}</p>
      )}
      <IslemDurumu sonuc={null} hata={model.sonucEksik ?? model.eksik} />
      <SonucEylemleri ana={ana}>
        {burada || (secilir && !secildi) ? (
          <IkincilDugme
            aria-disabled={model.bekliyor || undefined}
            onMouseDown={odakKalsin}
            onClick={notaGec}
          >
            {t('crm:akis.notEkleyin')}
          </IkincilDugme>
        ) : null}
      </SonucEylemleri>
    </SonucKabi>
  );
}

/** 3. adım: not, takip günü, görüşmenin türü ve biten görev. */
export function NotAdimi({ model, yollar }: { model: GorusmeSonucuModeli; yollar: KayitYollari }) {
  const { t } = useTranslation();
  return (
    <SonucKabi model={model}>
      <GeriAlinmazUyarisi model={model.durum} />
      <NotVeTakip model={model} kaydet={yollar.kaydet} />
      <IslemDurumu sonuc={null} hata={model.eksik} />
      <SonucEylemleri
        ana={{ ad: t('crm:akis.kaydetVeDevam'), bas: yollar.kaydet, bekliyor: model.bekliyor }}
      >
        {yollar.kaydetVeGec ? (
          <IkincilDugme
            // Ana düğme beklerken kendi işaretini gösterir. İkinci düğme basış almaz, odağını korur.
            aria-disabled={model.bekliyor || undefined}
            onMouseDown={odakKalsin}
            onClick={yollar.kaydetVeGec}
          >
            {t('crm:gorusmeSonucu.kaydetVeGec')}
          </IkincilDugme>
        ) : null}
      </SonucEylemleri>
    </SonucKabi>
  );
}

/**
 * 4. adım: bu adayın durumuna uyan işler. Uyan iş yoksa kişi bunu okur ve sıradaki adaya geçer.
 * Kaydedilmemiş giriş varsa önce o söylenir ve ana düğme kaydetmedir.
 */
export function SonrakiIsAdimi({
  durum,
  girisVar,
  kaydedilmeyen,
  bekliyor,
  yollar,
  isler,
  bitis,
  children,
}: {
  /** Seçilen sonuç. Geri alınamıyorsa uyarısı burada da yazar. */
  durum: GorusmeSonucuModeli['durum'];
  /** Kaydedilecek giriş var mı? Kayıt sürerken de doğrudur, düğme yerinde bekler. */
  girisVar: boolean;
  /** Kaydedilmeyen girişi anlatan cümle. Giriş yoksa ya da kayıt sürüyorsa boştur. */
  kaydedilmeyen: string | null;
  bekliyor: boolean;
  yollar: KayitYollari;
  isler: readonly IsSecenegi[];
  bitis: Bitis | null;
  /** Dönüşen fırsat ya da çalışan randevu bağlantısı. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      {kaydedilmeyen ? <KaydedilmediUyarisi>{kaydedilmeyen}</KaydedilmediUyarisi> : null}
      <GeriAlinmazUyarisi model={durum} />
      {girisVar ? (
        <SonucEylemleri
          ana={{
            ad: yollar.kaydetVeGec
              ? t('crm:gorusmeSonucu.kaydetVeGec')
              : t('crm:gorusmeSonucu.kaydet'),
            bas: yollar.kaydetVeGec ?? yollar.kaydet,
            bekliyor,
          }}
        >
          {yollar.kaydetVeGec ? (
            <IkincilDugme aria-disabled={bekliyor || undefined} onClick={yollar.kaydet}>
              {t('crm:gorusmeSonucu.kaydet')}
            </IkincilDugme>
          ) : null}
        </SonucEylemleri>
      ) : null}
      {children}
      {isler.length > 0 ? (
        <IsSecenekleri etiket={t('crm:akis.isler')} isler={isler} />
      ) : (
        <p className={crm.cumle}>{t('crm:akis.isYok')}</p>
      )}
      {bitis && !girisVar ? (
        <EylemSatiri>
          <BitisDugmesi bitis={bitis} />
        </EylemSatiri>
      ) : null}
    </>
  );
}
