import { ArrowRightIcon, type Simge } from '@/tasarim/simge';
import stiller from './IsSecenekleri.module.css';

export interface IsSecenegi {
  kod: string;
  simge: Simge;
  /** İşin adı. Fiille biter. */
  ad: string;
  /** İşin ne yaptığını anlatan kısa cümle. */
  aciklama: string;
  tiklandi?: () => void;
  /** Başka programda açılan iş, örneğin `mailto:`. Satır o zaman bağlantıdır. */
  href?: string;
}

/** Kaydın durumuna uyan işler. Her iş bir satırdır: simge, ad ve ne olacağı. Uymayan iş çizilmez. */
export function IsSecenekleri({ etiket, isler }: { etiket: string; isler: readonly IsSecenegi[] }) {
  if (isler.length === 0) return null;
  return (
    <ul className={stiller.isler} aria-label={etiket}>
      {isler.map(({ kod, simge: IsSimgesi, ad, aciklama, tiklandi, href }) => {
        const icerik = (
          <>
            <IsSimgesi aria-hidden size="1.5em" className={stiller.simge} />
            <span className={stiller.yazi}>
              <span className={stiller.ad}>{ad}</span>{' '}
              <span className={stiller.aciklama}>{aciklama}</span>
            </span>
            <ArrowRightIcon aria-hidden size="1.25em" className={stiller.ok} />
          </>
        );
        return (
          <li key={kod}>
            {href ? (
              <a href={href} className={stiller.is} data-is={kod}>
                {icerik}
              </a>
            ) : (
              <button type="button" className={stiller.is} data-is={kod} onClick={tiklandi}>
                {icerik}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
