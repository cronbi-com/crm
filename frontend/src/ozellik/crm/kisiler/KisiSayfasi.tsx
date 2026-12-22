import { Link, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { FirsatKartiGorunumu } from '../firsatlar/FirsatPanosu';
import stiller from '../ortak/crm.module.css';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { Gecmis, KayitSayfasi } from '../ortak/KayitSayfasi';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bilgiler, Bolum, Iletisim } from '../ortak/parcalar';
import type { Kisi } from '../sorgular';
import { useKisi, type KisiModeli } from './useKisiler';

export function KisiIcerigi({ model, kisi }: { model: KisiModeli; kisi: Kisi }) {
  const { t } = useTranslation();
  return (
    <>
      <section className={stiller.yuzey} aria-label={kisi.ad}>
        <h2 className={stiller.kayitAdi}>{kisi.ad}</h2>
        <p className={stiller.cumle}>{model.gorevCumlesi}</p>
        <Iletisim
          telefon={model.telefon}
          eposta={model.eposta}
          araMetni={t('crm:kisi.ara')}
          epostaMetni={t('crm:kisi.eposta')}
          telefonYokMetni={t('crm:kisi.telefonYok')}
        />
      </section>

      <KayitIslemleri kayitTuru="kisi" kayitKodu={kisi.kod} />

      <Bolum baslik={t('crm:kisi.firsatlarBasligi')}>
        {model.firsatlar.length === 0 ? (
          <p className={stiller.ikincilCumle}>{t('crm:kisi.firsatYok')}</p>
        ) : (
          <ul className={stiller.liste} aria-label={t('crm:kisi.firsatlarBasligi')}>
            {model.firsatlar.map((kart) => (
              <FirsatKartiGorunumu key={kart.kod} kart={kart} asama />
            ))}
          </ul>
        )}
      </Bolum>

      <Bolum baslik={t('crm:notlar.baslik')}>
        <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
      </Bolum>

      <DestekTalepleri talepler={model.destekTalepleri} kayitTuru="kisi" kayitKodu={kisi.kod} />

      <Dosyalar kayitTuru="kisi" kayitKodu={kisi.kod} />

      <Bolum baslik={t('crm:kisi.bilgilerBasligi')}>
        <Bilgiler
          bilgiler={[
            {
              etiket: t('crm:alan.kurum'),
              deger:
                kisi.kurum_kodu && kisi.kurum_adi ? (
                  <Link to={`/crm/kurumlar/${kisi.kurum_kodu}`} className={stiller.kayitBaglantisi}>
                    {kisi.kurum_adi}
                  </Link>
                ) : (
                  t('crm:alan.yok')
                ),
            },
            { etiket: t('crm:alan.unvan'), deger: kisi.unvan ?? t('crm:alan.yok') },
            { etiket: t('crm:alan.telefon'), deger: kisi.telefon ?? t('crm:alan.yok') },
            { etiket: t('crm:alan.eposta'), deger: kisi.eposta ?? t('crm:alan.yok') },
          ]}
        />
      </Bolum>

      <Gecmis hareketler={model.hareketler} kayitGoster />
    </>
  );
}

/** Bir kişinin sayfası: arama düğmesi, fırsatları, notları ve bilgileri. */
function KisiGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useKisi(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/kisiler', metin: t('crm:geri.kisiler') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.kisi ? <KisiIcerigi model={model} kisi={model.kisi} /> : null}
    </KayitSayfasi>
  );
}

/** Gövde kayıt koduyla anahtarlanır. Böylece bir kişinin taslağı başka kişiye taşınmaz. */
export default function KisiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.kisiKodu ?? '';
  return <KisiGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
