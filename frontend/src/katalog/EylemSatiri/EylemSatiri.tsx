import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { EYLEM_KURALLARI, kararVer, type EylemDurumu } from '@/tasarim/sistem/kurallar';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './EylemSatiri.module.css';
import { tanim } from './tanim';

export interface Eylem {
  kimlik: string;
  /** Düğmenin tam adı. Fiille biter. Ekran okuyucu her biçimde bu adı okur. */
  etiket: string;
  /** Karo biçiminde görünen kısa ad. Tam adın içinde geçer. */
  kisaEtiket?: string;
  simge?: ReactNode;
  tiklandi?: () => void;
  /** `tel:` ya da `mailto:` gibi bir adres. */
  adres?: string;
  ton?: 'tehlike';
  bekliyor?: boolean;
  kapali?: boolean;
}

export interface EylemSatiriOzellikleri {
  /** Eylemlerin verisi. Karo biçimi yalnız veriyle çizilir. */
  eylemler?: readonly Eylem[];
  /** Hazır düğmeler. Satır yalnız yerleşimi verir. */
  children?: ReactNode;
  yer?: EylemDurumu['yer'];
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Bu uzunluktan sonra yazı yarım satıra sığmaz. Düğme kendi satırını alır. */
const YARIM_SATIRA_SIGAN = 17;

/** Bu uzunluğa kadar olan yazı üçte bir satıra sığar. */
const UCTE_BIRE_SIGAN = 7;

/** Parçanın (`<>`) içindeki düğmeleri açar. Açılmazsa iki düğme tek hücreye düşer ve yapışır. */
function duzListe(oge: ReactNode): ReactNode[] {
  return Children.toArray(oge).flatMap((o) =>
    isValidElement<{ children?: ReactNode }>(o) && o.type === Fragment
      ? duzListe(o.props.children)
      : [o],
  );
}

/** Hazır düğmenin yazı uzunluğu. Yazısı okunamayan düğme uzun sayılmaz, kısa da sayılmaz. */
function yaziBoyu(oge: ReactNode): number {
  if (!isValidElement<{ children?: ReactNode }>(oge)) return YARIM_SATIRA_SIGAN;
  const yazi = oge.props.children;
  return typeof yazi === 'string' ? yazi.length : YARIM_SATIRA_SIGAN;
}

/**
 * Yan yana duran düğmelerin tek düzeni. Biçimi ekran değil, `EYLEM_KURALLARI` seçer.
 * Telefonda düğmeler satırı eşit paylaşır. Kaydın üst kartında simgeli karo olur.
 */
export function EylemSatiri({ eylemler, children, yer = 'satir', ai }: EylemSatiriOzellikleri) {
  const telefonda = useYerlesim() === 'telefon';
  const hazirlar = duzListe(children);
  // Ana düğme telefonda alt çubuktadır. Bu yüzden biçimi verideki eylemler belirler.
  const sayi = eylemler?.length ? eylemler.length : hazirlar.length;
  const kisa =
    hazirlar.every((oge) => yaziBoyu(oge) <= UCTE_BIRE_SIGAN) &&
    (eylemler ?? []).every((e) => (e.kisaEtiket ?? e.etiket).length <= UCTE_BIRE_SIGAN);
  const bicim = kararVer(EYLEM_KURALLARI, { sayi, kisa, telefonda, yer });
  if (bicim === 'yok') return null;
  return (
    <div
      className={stiller.satir}
      data-bicim={bicim}
      {...aiOznitelikleri('eylem-satiri', ai, tanim.ai.eylemler)}
    >
      {hazirlar.map((oge, sira) => (
        <div
          key={sira}
          className={stiller.hucre}
          data-uzun={yaziBoyu(oge) > YARIM_SATIRA_SIGAN || undefined}
        >
          {oge}
        </div>
      ))}
      {eylemler?.map((eylem) => (
        <div
          key={eylem.kimlik}
          className={stiller.hucre}
          data-uzun={(eylem.kisaEtiket ?? eylem.etiket).length > YARIM_SATIRA_SIGAN || undefined}
        >
          <IkincilDugme
            {...(eylem.adres ? { href: eylem.adres } : {})}
            {...(eylem.tiklandi ? { onClick: eylem.tiklandi } : {})}
            {...(eylem.simge ? { icon: eylem.simge } : {})}
            {...(eylem.ton ? { 'data-ton': eylem.ton } : {})}
            aria-label={eylem.etiket}
            loading={eylem.bekliyor ?? false}
            disabled={eylem.kapali ?? false}
          >
            {bicim === 'dogal' && yer === 'satir'
              ? eylem.etiket
              : (eylem.kisaEtiket ?? eylem.etiket)}
          </IkincilDugme>
        </div>
      ))}
    </div>
  );
}
