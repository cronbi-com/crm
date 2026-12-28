import { Fragment } from 'react';
import stiller from './crm.module.css';

/** Kayıt kodu: üç büyük harf, tire ve sayı. Örneğin ADY-0002. */
const KOD = /([A-Z]{3}-\d+)/;

/**
 * İçinde kayıt kodu geçen cümle. Kod dar ekranda tireden bölünmez, bütünüyle alt satıra iner.
 * Cümlenin geri kalanı kelimeler arasından sarılır.
 */
export function KodluMetin({ metin }: { metin: string }) {
  return metin.split(KOD).map((parca, sira) =>
    // `split` yakalanan kodları tek sıralara koyar.
    sira % 2 === 1 ? (
      <span key={sira} className={stiller.kod}>
        {parca}
      </span>
    ) : (
      <Fragment key={sira}>{parca}</Fragment>
    ),
  );
}
