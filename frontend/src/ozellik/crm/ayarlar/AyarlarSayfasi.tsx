import { RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useYapayZekaYonetimi } from '@/baglanti/api/yapayZeka';
import { useOturum } from '@/baglanti/oturum';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { adresBul } from '@/uygulama/adresler';
import { type AyarGrubuKimligi, gorunenAyarGruplari } from '@/uygulama/hooks/ayarGruplari';
import ortak from '../ortak/crm.module.css';
import stiller from './AyarlarSayfasi.module.css';

/**
 * "Ayarlar" sayfası: bütün CRM ayarlarının tek kapısı.
 * Her satır ayarın adını ve cevapladığı soruyu yazar. Bütün satır tıklanır.
 */
export default function AyarlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const yapayZekaAyari = useYapayZekaYonetimi(oturum !== null);
  const adlar: Record<AyarGrubuKimligi, string> = {
    genel: t('crm:ayarlar.grup.genel'),
    iletisim: t('crm:ayarlar.grup.iletisim'),
    kullanicilar: t('crm:ayarlar.grup.kullanicilar'),
  };
  const gruplar = oturum ? gorunenAyarGruplari(oturum.aktifRol, yapayZekaAyari) : [];
  return (
    <div className={ortak.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
        kapsam={false}
      />
      {gruplar.length === 0 ? <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu> : null}
      <div className={stiller.gruplar}>
        {gruplar.map((grup) => (
          <section key={grup.kimlik} aria-labelledby={`ayar-${grup.kimlik}`}>
            <h2 id={`ayar-${grup.kimlik}`} className={stiller.baslik}>
              {adlar[grup.kimlik]}
            </h2>
            <ul className={stiller.liste}>
              {grup.ogeler.map((kimlik) => (
                <li key={kimlik}>
                  <Link to={adresBul(kimlik)?.yol ?? '/'} className={stiller.satir}>
                    <span className={stiller.metin}>
                      <span className={stiller.ad}>{t(`crm:rotalar.${kimlik}.baslik`)}</span>
                      <span className={stiller.soru}>{t(`crm:rotalar.${kimlik}.soru`)}</span>
                    </span>
                    <RightOutlined aria-hidden className={stiller.ok} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
