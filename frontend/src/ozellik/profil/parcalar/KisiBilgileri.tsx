import { Link } from '@tanstack/react-router';
import { Form, Input } from 'antd';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { AnaDugme } from '@/katalog/AnaDugme';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TelefonGirisi } from '@/katalog/TelefonGirisi';
import { adresBul } from '@/uygulama/adresler';
import { profilAi } from '../ai';
import stiller from '../profil.module.css';
import type { Hesap, IsDurumu, KisiAlanlari } from '../useHesabim';
import { IsSonucu } from './Bolum';
import { rolAdi } from './metinler';

/**
 * Kişinin bilgileri. Adını, soyadını ve telefonunu kendisi düzeltir.
 * E-posta ve rol yalnız okunur. Altında kimin değiştirdiği yazar.
 */
export function KisiBilgileri({
  hesap,
  kayit,
  saltOkunur,
}: {
  hesap: Hesap;
  kayit: IsDurumu<KisiAlanlari>;
  /** Hesabı ana uygulama yönetiyorsa form çizilmez. */
  saltOkunur: boolean;
}) {
  const { t } = useTranslation();
  // Ortağın sayfasında ana düğme kendi türünün formundadır. Bir ekranda tek ana düğme olur.
  const Kaydet = hesap.ortak_kodu ? IkincilDugme : AnaDugme;
  const kullanicilar = adresBul('crm-kullanicilar');
  const satirlar: [string, string][] = [
    ...(saltOkunur
      ? ([
          [t('profil:kisi.adSoyad'), `${hesap.ad} ${hesap.soyad}`.trim()],
          [t('profil:kisi.telefon'), hesap.telefon || t('profil:kisi.telefonYok')],
        ] as [string, string][])
      : []),
    [t('profil:kisi.eposta'), hesap.eposta],
    [t('profil:kisi.rol'), rolAdi(hesap.rol, t)],
    [t('profil:kisi.calismaAlani'), hesap.proje_adi],
    ...(hesap.ortak_kodu
      ? ([[t('profil:kisi.ortakKodu'), hesap.ortak_kodu]] as [string, string][])
      : []),
  ];
  return (
    <section className={stiller.bolum} aria-labelledby="profil-kisi-basligi">
      <AiBaslikSatiri ai={profilAi(t('profil:kisi.baslik'))} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id="profil-kisi-basligi" className={stiller.baslik}>
          {t('profil:kisi.baslik')}
        </h2>
      </AiBaslikSatiri>
      {saltOkunur ? null : (
        <Form<KisiAlanlari>
          className={stiller.form}
          layout="vertical"
          requiredMark={false}
          name="hesabim-kisi"
          initialValues={{ ad: hesap.ad, soyad: hesap.soyad, telefon: hesap.telefon }}
          // Yeni yazılan daha kaydedilmedi. "Kaydedildi" yazısı kalmaz.
          onValuesChange={() => {
            if (kayit.oldu) kayit.sifirla();
          }}
          onFinish={(alanlar) =>
            kayit.yap({
              ad: alanlar.ad,
              soyad: alanlar.soyad ?? '',
              telefon: alanlar.telefon ?? '',
            })
          }
        >
          <Form.Item
            label={t('profil:kisi.ad')}
            name="ad"
            rules={[{ required: true, whitespace: true, message: t('profil:kisi.adGerekli') }]}
          >
            <Input autoComplete="given-name" maxLength={60} />
          </Form.Item>
          <Form.Item label={t('profil:kisi.soyad')} name="soyad">
            <Input autoComplete="family-name" maxLength={60} />
          </Form.Item>
          <Form.Item label={t('profil:kisi.telefon')} name="telefon">
            <TelefonGirisi autoComplete="tel" />
          </Form.Item>
          {/* Sonuç düğmenin üstündedir. Altında olsa telefonda alt çubuğun arkasında kalırdı. */}
          <IsSonucu
            hata={kayit.suruyor ? null : kayit.hata}
            basari={kayit.oldu ? t('profil:kisi.kaydedildi') : null}
          />
          <Kaydet htmlType="submit" loading={kayit.suruyor} className={stiller.dugme}>
            {t('profil:kisi.kaydedin')}
          </Kaydet>
        </Form>
      )}
      <dl className={stiller.liste}>
        {satirlar.map(([ad, deger]) => (
          <div key={ad} className={stiller.satir}>
            <dt className={stiller.ad}>{ad}</dt>
            <dd className={stiller.deger}>{deger}</dd>
          </div>
        ))}
      </dl>
      {saltOkunur ? (
        <p className={stiller.metin}>{t('profil:kisi.anaUygulamada')}</p>
      ) : (
        <div className={stiller.paragraflar}>
          <p className={stiller.metin}>
            {hesap.rol === 'sahip' ? t('profil:kisi.rolSahipten') : t('profil:kisi.rolKimden')}
          </p>
          <p className={stiller.metin}>{t('profil:kisi.epostaKimden')}</p>
        </div>
      )}
      {!saltOkunur && hesap.rol === 'sahip' && kullanicilar ? (
        <Link to={kullanicilar.yol} className={stiller.baglanti}>
          {t('profil:kisi.kullanicilaraGidin')}
        </Link>
      ) : null}
    </section>
  );
}
