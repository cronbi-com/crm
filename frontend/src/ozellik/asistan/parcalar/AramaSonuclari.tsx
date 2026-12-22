import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AsistanKayitSonucu } from '@/baglanti/asistan';
import type { SayfaSonucu } from '../model/sayfaArama';
import { IcBaglanti } from './IcBaglanti';
import stiller from './parcalar.module.css';

/**
 * "Ara" kipinin sonuçları. Önce sayfalar, sonra kayıtlar listelenir.
 * Her sonuç bir ekrana gider. Kayıtlar sunucudan gelir. Kullanıcı yalnız görebildiğini görür.
 */
export function AramaSonuclari({
  sonuclar,
  kayitlar,
  turAdi,
  secildi,
}: {
  sonuclar: SayfaSonucu[];
  /** Kayıt sonuçları. `null` ise kayıt araması yoktur ya da sürüyordur. */
  kayitlar: AsistanKayitSonucu[] | null;
  turAdi: (tur: string) => string;
  secildi?: () => void;
}) {
  const { t } = useTranslation();
  const baslik = useId();
  const kayitBasligi = useId();
  return (
    <div className={stiller.arama} aria-live="polite">
      <section aria-labelledby={baslik} className={stiller.arama}>
        <h3 id={baslik} className={stiller.altBaslik}>
          {t('asistan:niyet.aramaBasligi')}
        </h3>
        {sonuclar.length === 0 ? (
          <p className={stiller.aciklama}>{t('asistan:niyet.aramaBos')}</p>
        ) : (
          <>
            <p className={stiller.aciklama}>{t('asistan:niyet.aramaIpucu')}</p>
            <ul className={stiller.aramaListesi}>
              {sonuclar.map((s) => (
                <li key={s.kimlik}>
                  <span onClickCapture={secildi}>
                    <IcBaglanti adres={s.yol} className={stiller.aramaBaglantisi}>
                      <span className={stiller.aramaBasligi}>{s.baslik}</span>
                      <span className={stiller.aramaSorusu}>{s.soru}</span>
                    </IcBaglanti>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {kayitlar ? (
        <section aria-labelledby={kayitBasligi} className={stiller.arama}>
          <h3 id={kayitBasligi} className={stiller.altBaslik}>
            {t('asistan:niyet.kayitlarBasligi')}
          </h3>
          {kayitlar.length === 0 ? (
            <p className={stiller.aciklama}>{t('asistan:niyet.kayitlarBos')}</p>
          ) : (
            <ul className={stiller.aramaListesi}>
              {kayitlar.map((k) => (
                <li key={`${k.tur}:${k.kimlik}`}>
                  <span onClickCapture={secildi}>
                    <IcBaglanti adres={k.adres} className={stiller.aramaBaglantisi}>
                      <span className={stiller.aramaBasligi}>{k.baslik}</span>
                      <span className={stiller.aramaSorusu}>
                        {turAdi(k.tur)}. {k.aciklama}
                      </span>
                    </IcBaglanti>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
