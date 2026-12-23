import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AnaDugme } from '@/katalog/AnaDugme';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { iletisimAi } from '../ai';
import type { YardimKisisi, YardimModeli } from '../useYardim';
import stiller from './KisiListesi.module.css';

export interface KisiListesiOzellikleri {
  baslik: string;
  durum: YardimModeli['kisiDurumu'];
  /** Backend'in hata cümlesi. */
  hataMesaji: string | null;
  yenidenIste: () => void;
  kisiler: readonly YardimKisisi[];
}

/**
 * Her konu için kime yazılacağını ve e-posta eylemini gösterir. Kişileri backend verir.
 * Adresi girilmiş kişi `mailto:` bağlantısı taşır. Adresi girilmemiş kişide bağlantı yoktur.
 * O kişide yalnız backend'in cümlesi yazar. Her konunun AI düğmesi başlığının sağında durur.
 */
export function KisiListesi({
  baslik,
  durum,
  hataMesaji,
  yenidenIste,
  kisiler,
}: KisiListesiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.kok} aria-labelledby={baslikKimligi} data-bolum="kisiler">
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {baslik}
      </h2>
      {durum === 'yukleniyor' ? <YukleniyorDurumu metin={t('yardim:kisiler.yukleniyor')} /> : null}
      {durum === 'hata' ? (
        <HataDurumu
          baslik={t('yardim:kisiler.hataBaslik')}
          aciklama={hataMesaji ?? undefined}
          tekrarDene={yenidenIste}
        />
      ) : null}
      {durum === 'hazir' ? (
        <ul className={stiller.liste}>
          {kisiler.map((kisi) => {
            const Dugme = kisi.ana ? AnaDugme : IkincilDugme;
            return (
              <li
                key={kisi.kimlik}
                className={stiller.kisi}
                data-kisi={kisi.kimlik}
                data-ayarli={kisi.baglanti ? 'evet' : 'hayir'}
              >
                <div className={stiller.ust}>
                  <AiBaslikSatiri
                    ai={iletisimAi(t, kisi.kimlik, kisi.konu)}
                    varsayilanEylemler={UCLU_EYLEMLER}
                  >
                    <h3 className={stiller.konu}>{kisi.konu}</h3>
                  </AiBaslikSatiri>
                </div>
                <p className={stiller.metin}>{kisi.aciklama}</p>
                {/* Cümleyi backend yazar: konuya kim bakar ya da adres neden yok. */}
                <p className={stiller.metin}>{kisi.cumle}</p>
                {kisi.baglanti ? (
                  <>
                    <p className={stiller.adres}>{kisi.adresMetni}</p>
                    <Dugme href={kisi.baglanti} className={stiller.eylem}>
                      {kisi.eylemEtiketi}
                    </Dugme>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
