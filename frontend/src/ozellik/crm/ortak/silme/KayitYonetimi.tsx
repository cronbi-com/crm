import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { EylemSatiri, type Eylem } from '@/katalog/EylemSatiri';
import { PencilSimpleIcon, TrashIcon } from '@/tasarim/simge';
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
 * Kaydın iki düğmesi: "Düzenleyin" ve "Silin". Her kayıt sayfasında üst kartta, adın yanındadır.
 * Telefonda adın hemen altındadır, kullanıcı aşağı kaydırmadan bulur.
 * Yapamayacağı işin düğmesini kullanıcı görmez. Düğmenin yerinde nedeni ve yapılacak iş yazar.
 */
export function KayitYonetimi({
  duzenle,
  sil,
  silinmez = false,
}: {
  /** Kullanıcı kayda yazamıyorsa `null`. */
  duzenle: KayitDuzenleme | null;
  sil: SilinecekKayit;
  /** Kaydın durumu silmeyi kesin kapatıyor. Örneğin gönderilen teklif. Nedeni sunucu yazar. */
  silinmez?: boolean;
}) {
  const { t } = useTranslation();
  const silebilir = useSilmeYetkisi(sil.tur);
  const { silmeKurulu, kendiKaydiniSilebilir, sorumluAtayabilir } = useIzinler();
  const engel = duzenle?.engel ?? null;
  // Kural kesinse sunucuya düğmeden önce sorulur. Engel varsa düğme yerine nedeni yazar.
  const engelSorgusu = useSilmeOnizlemeSorgusu(silinmez && silebilir ? sil : null);
  const silmeEngeli = silinmez && silebilir ? (engelSorgusu.data?.engel ?? null) : null;
  const engelBekleniyor = silinmez && silebilir && engelSorgusu.isPending;
  /**
   * Kaydı yazan ama silemeyen kullanıcı nedenini okur. Yalnız okuyan kullanıcıya yazılmaz.
   * Silme sitede kurulu değilse yönetim de silemez. Eski sunucu bunu söylemez, yönetimin izni gösterir.
   */
  function silmeNedeni(): string | null {
    if (duzenle === null || silebilir) return null;
    if (silmeKurulu === false || (silmeKurulu === null && sorumluAtayabilir)) {
      return silmeSunulur ? t('crm:silme.siteKapali') : null;
    }
    return silmeKurulu || kendiKaydiniSilebilir ? t('crm:silme.yonetimSiler') : null;
  }
  const neden = silmeNedeni();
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
      {eylemler.length > 0 ? <EylemSatiri eylemler={eylemler} /> : null}
      {engel ? <p className={crm.ikincilCumle}>{engel}</p> : null}
      {engel ? duzenle?.yollar : null}
      {silmeEngeli ? <p className={crm.ikincilCumle}>{silmeEngeli}</p> : null}
      {neden ? <p className={crm.ikincilCumle}>{neden}</p> : null}
    </div>
  );
}
