import { Link } from '@tanstack/react-router';
import { forwardRef, type Ref } from 'react';
import { aiOznitelikleri } from '@/katalog/ai';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { AgSatiri } from '../useAgEkrani';
import stiller from './AgAgaci.module.css';

interface KisiOzellikleri {
  satir: AgSatiri;
  baglantiRef?: Ref<HTMLAnchorElement>;
}

/** Ağdaki tek kişi ve altındakiler. Seviye hem girinti hem sözle gösterilir. */
function Kisi({ satir, baglantiRef }: KisiOzellikleri) {
  return (
    <li className={stiller.oge} data-ortak-kodu={satir.kod}>
      <div className={stiller.kisi} {...aiOznitelikleri('ag-kisisi', satir.ai)}>
        <p className={stiller.ust}>
          <span className={stiller.seviye} data-kendisi={satir.kendisi || undefined}>
            {satir.seviyeMetni}
          </span>
          <span className={stiller.tur}>{satir.turAdi}</span>
        </p>
        {satir.baglanti ? (
          <Link
            ref={baglantiRef}
            to="/ag/$ortakKodu"
            params={{ ortakKodu: satir.baglanti }}
            className={stiller.ad}
          >
            {satir.ad}
          </Link>
        ) : (
          <p className={stiller.adMetni}>{satir.ad}</p>
        )}
        {satir.tutarlar.map((cumle) => (
          <p key={cumle.kalip} className={stiller.cumle}>
            <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={satir.tutarAi} />
          </p>
        ))}
        {satir.musteriMetni ? <p className={stiller.cumle}>{satir.musteriMetni}</p> : null}
        {satir.gizliMetni ? <p className={stiller.gizli}>{satir.gizliMetni}</p> : null}
      </div>
      {satir.altlar.length > 0 ? (
        <ul className={stiller.altListe}>
          {satir.altlar.map((alt) => (
            <Kisi key={alt.kod} satir={alt} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

interface AgAgaciOzellikleri {
  satirlar: AgSatiri[];
  baslik: string;
  /** Bu sıradaki üst satırın bağlantısı dışarıya verilir. Odak için kullanılır. */
  odakSirasi: number | null;
}

/** İç içe liste. Ekran okuyucu seviyeyi liste derinliğinden ve sözden anlar. */
export const AgAgaci = forwardRef<HTMLAnchorElement, AgAgaciOzellikleri>(function AgAgaci(
  { satirlar, baslik, odakSirasi },
  ref,
) {
  return (
    <ul className={stiller.liste} aria-label={baslik}>
      {satirlar.map((satir, sira) => (
        <Kisi key={satir.kod} satir={satir} baglantiRef={sira === odakSirasi ? ref : undefined} />
      ))}
    </ul>
  );
});
