import { IcBaglanti } from './IcBaglanti';
import stiller from './parcalar.module.css';

/** Kaynak bağlantıları. Yan yana duran küçük etiketlerdir. Sığmayan etiket alt satıra geçer. */
export function KaynakEtiketleri({
  kaynaklar,
}: {
  kaynaklar: readonly { baslik: string; adres: string }[];
}) {
  return (
    <ul className={stiller.kaynaklar}>
      {kaynaklar.map((k) => (
        <li key={k.adres}>
          <IcBaglanti adres={k.adres} className={stiller.kaynakEtiketi}>
            {k.baslik}
          </IcBaglanti>
        </li>
      ))}
    </ul>
  );
}
