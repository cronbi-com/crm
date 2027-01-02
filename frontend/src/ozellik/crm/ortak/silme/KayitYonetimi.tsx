import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { EylemSatiri, type Eylem } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PencilSimpleIcon, TrashIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import crm from '../crm.module.css';
import { useIzinler } from '../useIzinler';
import { silmeIste, type SilinecekKayit } from './depo';
import stiller from './silme.module.css';
import { useSilmeOnizlemeSorgusu } from './sorgular';
import { silmeAdi } from './turler';
import { useSilmeYetkisi } from './useSilmeYetkisi';

export interface KayitDuzenleme {
  /** Düğmenin tam adı. Örneğin "Adayı düzenleyin". */
  etiket: string;
  ac: () => void;
  /** Kayıt şu an düzenlenemiyorsa nedeni. Düğmenin yerinde yazar. */
  engel?: string | null | undefined;
  /** Bilginin değiştirildiği başka sayfaların bağlantıları. Nedenin altında durur. */
  yollar?: ReactNode;
}

/** Frappe CRM'de silme hiç yoktur. Orada “henüz açık değil” cümlesi yanlış olurdu. */
const silmeSunulur = !CRM_KIPI;

/**
 * Silme düğmesinin neden olmadığını yazar. Kaydı yazan ama silemeyen kullanıcı okur.
 * Yalnız okuyan kullanıcıya yazılmaz. Silme sitede kurulu değilse yönetim de silemez.
 * Eski sunucu bunu söylemez, yönetimin izni gösterir.
 */
export function SilmeNedeni({
  tur,
  duzenlenir,
}: {
  tur: SilinecekKayit['tur'];
  duzenlenir: boolean;
}) {
  const { t } = useTranslation();
  const silebilir = useSilmeYetkisi(tur);
  const { silmeKurulu, kendiKaydiniSilebilir, sorumluAtayabilir } = useIzinler();
  if (!duzenlenir || silebilir) return null;
  let neden: string | null = null;
  if (silmeKurulu === false || (silmeKurulu === null && sorumluAtayabilir)) {
    neden = silmeSunulur ? t('crm:silme.siteKapali') : null;
  } else if (silmeKurulu || kendiKaydiniSilebilir) {
    neden = t('crm:silme.yonetimSiler');
  }
  return neden ? <p className={crm.ikincilCumle}>{neden}</p> : null;
}

/**
 * Kaydın iki düğmesi: "Düzenleyin" ve "Silin". Her kayıt sayfasında üst kartta, adın yanındadır.
 * Telefonda adın hemen altındadır, kullanıcı aşağı kaydırmadan bulur.
 * Yapamayacağı işin düğmesini kullanıcı görmez. Düğmenin yerinde nedeni ve yapılacak iş yazar.
 */
export function KayitYonetimi({
  duzenle,
  sil,
  silinmez = false,
  sikisik = false,
}: {
  /** Kullanıcı kayda yazamıyorsa `null`. */
  duzenle: KayitDuzenleme | null;
  sil: SilinecekKayit;
  /** Kaydın durumu silmeyi kesin kapatıyor. Örneğin gönderilen teklif. Nedeni sunucu yazar. */
  silinmez?: boolean;
  /** Düğmeler az yer kaplar. Silme yalnız simgedir, telefonda düzenleme de öyledir. Adları değişmez. Sayfa `SilmeNedeni` parçasını kendisi çizer. */
  sikisik?: boolean;
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const silebilir = useSilmeYetkisi(sil.tur);
  const engel = duzenle?.engel ?? null;
  // Kural kesinse sunucuya düğmeden önce sorulur. Engel varsa düğme yerine nedeni yazar.
  const engelSorgusu = useSilmeOnizlemeSorgusu(silinmez && silebilir ? sil : null);
  const silmeEngeli = silinmez && silebilir ? (engelSorgusu.data?.engel ?? null) : null;
  const engelBekleniyor = silinmez && silebilir && engelSorgusu.isPending;
  const eylemler: Eylem[] = [];
  if (duzenle && engel === null) {
    eylemler.push({
      kimlik: 'duzenle',
      etiket: duzenle.etiket,
      kisaEtiket: t('crm:silme.duzenleyin'),
      simge: <PencilSimpleIcon aria-hidden size="1.25em" />,
      tiklandi: duzenle.ac,
    });
  }
  if (silebilir && silmeEngeli === null && !engelBekleniyor) {
    eylemler.push({
      kimlik: 'sil',
      etiket: silmeAdi(t, sil.tur),
      kisaEtiket: t('crm:silme.sil'),
      simge: <TrashIcon aria-hidden size="1.25em" />,
      ton: 'tehlike',
      tiklandi: () => silmeIste(sil),
    });
  }
  if (eylemler.length === 0 && engel === null && silmeEngeli === null) return null;
  return (
    <div className={stiller.yonetim} data-parca="kayit-yonetimi">
      {sikisik && eylemler.length > 0 ? (
        <div className={stiller.sikisikDugmeler}>
          {eylemler.map((eylem) => {
            const yalnizSimge = telefonda || eylem.kimlik === 'sil';
            return (
              <IkincilDugme
                key={eylem.kimlik}
                yalnizSimge={yalnizSimge}
                aria-label={eylem.etiket}
                icon={eylem.simge}
                onClick={eylem.tiklandi}
                {...(eylem.ton ? { 'data-ton': eylem.ton } : {})}
              >
                {yalnizSimge ? null : eylem.kisaEtiket}
              </IkincilDugme>
            );
          })}
        </div>
      ) : null}
      {!sikisik && eylemler.length > 0 ? <EylemSatiri eylemler={eylemler} /> : null}
      {engel ? <p className={crm.ikincilCumle}>{engel}</p> : null}
      {engel ? duzenle?.yollar : null}
      {silmeEngeli ? <p className={crm.ikincilCumle}>{silmeEngeli}</p> : null}
      {/* Az yer kaplayan düğmelerde nedeni sayfa kendisi çizer. Cümle adı ve numarayı aşağı itmez. */}
      {sikisik ? null : <SilmeNedeni tur={sil.tur} duzenlenir={duzenle !== null} />}
    </div>
  );
}
