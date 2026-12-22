import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { iletisimAi } from '../ai';
import type { YardimKisisi } from '../useYardim';
import stiller from './KisiListesi.module.css';

export interface KisiListesiOzellikleri {
  baslik: string;
  ornekNotu: string;
  ornekAciklama: string;
  kisiler: readonly YardimKisisi[];
}

/**
 * Her konu için kime yazılacağını ve e-posta eylemini gösterir.
 * Her konunun AI düğmesi başlığının sağında durur.
 */
export function KisiListesi({ baslik, ornekNotu, ornekAciklama, kisiler }: KisiListesiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.kok} aria-labelledby={baslikKimligi} data-bolum="kisiler">
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {baslik}
      </h2>
      <BilgiKutusu>
        <p className={stiller.not}>{ornekNotu}</p>
        <p className={stiller.not}>{ornekAciklama}</p>
      </BilgiKutusu>
      <ul className={stiller.liste}>
        {kisiler.map((kisi) => {
          const Dugme = kisi.ana ? AnaDugme : IkincilDugme;
          return (
            <li key={kisi.kimlik} className={stiller.kisi}>
              <div className={stiller.ust}>
                <AiBaslikSatiri
                  ai={iletisimAi(t, kisi.kimlik, kisi.konu)}
                  varsayilanEylemler={UCLU_EYLEMLER}
                >
                  <h3 className={stiller.konu}>{kisi.konu}</h3>
                </AiBaslikSatiri>
              </div>
              <p className={stiller.metin}>{kisi.aciklama}</p>
              <p className={stiller.adres}>{kisi.adresMetni}</p>
              <Dugme href={kisi.baglanti} className={stiller.eylem}>
                {kisi.eylemEtiketi}
              </Dugme>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
