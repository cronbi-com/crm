import type { AyarSatiri } from './ayarlariListele';
import stiller from './BlokDuzenleyici.module.css';

/** Ayarları salt okunur tanım listesi olarak çizer. İç içe ayarlar alt liste olur. */
export function AyarGorunumu({ satirlar, kimlik }: { satirlar: AyarSatiri[]; kimlik?: string }) {
  return (
    <dl className={stiller.tanimlar} id={kimlik}>
      {satirlar.map((satir) => (
        <div key={satir.anahtar} className={stiller.tanimSatiri}>
          <dt className={stiller.tanimEtiketi}>{satir.etiket}</dt>
          <dd className={stiller.tanimDegeri}>
            {satir.altSatirlar ? <AyarGorunumu satirlar={satir.altSatirlar} /> : satir.deger}
          </dd>
        </div>
      ))}
    </dl>
  );
}
