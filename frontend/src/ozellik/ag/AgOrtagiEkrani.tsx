import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import type { AgOrtagiEkrani as AgOrtagiEkraniModeli } from './useAgOrtagiEkrani';
import stiller from './AgOrtagiEkrani.module.css';

/** Bir alt ortağın ayrıntısı. Yalnız çizer. Başlık ve geri bağlantısı sayfadadır. */
export function AgOrtagiEkrani({ ekran }: { ekran: AgOrtagiEkraniModeli }) {
  const { t } = useTranslation();
  const aylarKimligi = useId();
  const musteriKimligi = useId();

  if (ekran.yukleniyor) return <YukleniyorDurumu metin={t('ag:ortak.yukleniyor')} />;
  if (ekran.yetkiYok) return <p className={stiller.durum}>{t('ag:ortak.yetkiYok')}</p>;
  if (ekran.bulunamadi) return <p className={stiller.durum}>{t('ag:ortak.bulunamadi')}</p>;
  if (ekran.hata || !ekran.ad) {
    return <HataDurumu aciklama={t('ag:hata.aciklama')} tekrarDene={ekran.tekrarDene} />;
  }

  return (
    <div className={stiller.govde}>
      <CevapBolumu baslik={ekran.ad}>
        {ekran.tutarlar.map((cumle) => (
          <p key={cumle.kalip}>
            <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={ekran.tutarAi} />
          </p>
        ))}
        {ekran.tutarGizliMetni ? <p>{ekran.tutarGizliMetni}</p> : null}
      </CevapBolumu>

      <div className={stiller.bilgiler}>
        {ekran.turMetni ? <p className={stiller.cumle}>{ekran.turMetni}</p> : null}
        {ekran.seviyeMetni ? <p className={stiller.cumle}>{ekran.seviyeMetni}</p> : null}
      </div>

      <section className={stiller.bolum} aria-labelledby={aylarKimligi}>
        <h2 id={aylarKimligi} className={stiller.bolumBasligi}>
          {t('ag:ortak.aylarBaslik')}
        </h2>
        {ekran.aylarMetni ? <p className={stiller.cumle}>{ekran.aylarMetni}</p> : null}
        {ekran.aylar.length > 0 ? (
          <ul className={stiller.liste}>
            {ekran.aylar.map((satir) => (
              <li key={satir.ay} className={stiller.satir}>
                <TutarCumlesi kalip={satir.kalip} deger={satir.deger} ai={ekran.ozetAi} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className={stiller.bolum} aria-labelledby={musteriKimligi}>
        <h2 id={musteriKimligi} className={stiller.bolumBasligi}>
          {ekran.musterilerBasligi}
        </h2>
        {ekran.musteriMetni ? <p className={stiller.cumle}>{ekran.musteriMetni}</p> : null}
        {ekran.musteriler.length > 0 ? (
          <ul className={stiller.liste}>
            {ekran.musteriler.map((ad, sira) => (
              <li key={`${ad}-${sira}`} className={stiller.satir}>
                {ad}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
