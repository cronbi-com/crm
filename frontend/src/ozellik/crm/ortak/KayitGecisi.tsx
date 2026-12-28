import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowRightIcon } from '@/tasarim/simge';
import stiller from './KayitGecisi.module.css';
import type { KayitGecisiModeli } from './useKayitGecisi';

/** Listedeki önceki ve sıradaki kayıt. Kullanıcı listeye dönmeden sıradaki kaydı açar. */
export function KayitGecisi({ gecis }: { gecis: KayitGecisiModeli }) {
  const { metinler, onceki, sonraki, yer, listedeDegil } = gecis;
  if (yer === null) return null;
  return (
    <nav aria-label={metinler.etiket} className={stiller.gecis}>
      <p className={stiller.yer} data-uyari={listedeDegil || undefined}>
        {yer}
      </p>
      <div className={stiller.baglantilar}>
        {onceki ? (
          <Link
            to={onceki.adres}
            className={stiller.baglanti}
            aria-label={metinler.oncekiAdi(onceki.ad)}
          >
            <ArrowLeftIcon aria-hidden size="1.25em" />
            {metinler.onceki}
          </Link>
        ) : null}
        {sonraki ? (
          <Link
            to={sonraki.adres}
            className={stiller.baglanti}
            data-yon="sonraki"
            aria-label={metinler.sonrakiAdi(sonraki.ad)}
          >
            {metinler.sonraki}
            <ArrowRightIcon aria-hidden size="1.25em" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
