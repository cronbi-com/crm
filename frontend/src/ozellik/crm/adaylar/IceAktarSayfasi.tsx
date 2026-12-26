import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { Bilgiler, Bolum, GeriBaglantisi } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import { useFormSemasiSorgusu, type IceAktarmaListesi } from '../sorgular';
import { AktarimDurumu } from './AktarimDurumu';
import { DosyaAlani } from './DosyaAlani';
import { SutunEsleme } from './SutunEsleme';
import { useOrnekDosya } from './useOrnekDosya';
import { iceAktarmaMetinleri, useIceAktarma, type IceAktarmaModeli } from './useIceAktarma';

function AktarmaFormu({ model }: { model: IceAktarmaModeli }) {
  const { t } = useTranslation();
  // Formu sunucunun şeması belirler. Personel satış temsilcisini seçer. Ortağın kişi ve kurum formu boştur.
  const sorgu = useFormSemasiSorgusu(model.metinler.form);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (!sema) {
    return (
      <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={() => void sorgu.refetch()} />
    );
  }
  return (
    <section className={stiller.yuzey} aria-label={t('crm:aktarim.aktarBasligi')}>
      {/* Gönder düğmesi sayfanın tek ana düğmesidir. Kullanıcı önce denetimi görür. */}
      <SemaForm
        sema={sema}
        onGonder={(alanlar) => void model.iceAktar(alanlar)}
        gonderEtiketi={model.metinler.aktar}
        devreDisi={!model.aktarilabilir || model.bekliyor}
        formKimligi="crm-ice-aktar"
      />
    </section>
  );
}

/** Adresin içe aktardığı kayıt türü. Üç adres aynı sayfayı kullanır. */
function adresinListesi(adresKimligi: string): IceAktarmaListesi {
  if (adresKimligi === 'crm-kisi-ice-aktar') return 'kisi';
  if (adresKimligi === 'crm-kurum-ice-aktar') return 'kurum';
  return 'aday';
}

/** Örnek dosyayı indirme düğmeleri. */
function OrnekDosya({ liste }: { liste: IceAktarmaListesi }) {
  const { t } = useTranslation();
  const ornek = useOrnekDosya(liste);
  return (
    <>
      <p className={stiller.cumle}>{t('crm:aktarim.ornek.aciklama')}</p>
      <EylemSatiri>
        <IkincilDugme loading={ornek.inen === 'xlsx'} onClick={() => void ornek.indir('xlsx')}>
          {t('crm:aktarim.ornek.xlsx')}
        </IkincilDugme>
        <IkincilDugme loading={ornek.inen === 'csv'} onClick={() => void ornek.indir('csv')}>
          {t('crm:aktarim.ornek.csv')}
        </IkincilDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={ornek.sonuc} hata={ornek.hata} />
    </>
  );
}

/** Dosya, sütunlar, denetim ve aktarma adımları. Büyük dosyada ilerleme görünür. */
function AktarmaAdimlari({ liste }: { liste: IceAktarmaListesi }) {
  const { t } = useTranslation();
  const model = useIceAktarma(liste);
  if (model.is.yukleniyor) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  const durum = (
    <AktarimDurumu
      model={model.is}
      listeAdresi={model.metinler.listeAdresi}
      listeyeDon={model.metinler.listeyeDon}
    />
  );
  // Aktarım sürerken ya da yarıda kalınca ilk iş odur. Yeni dosya sonra seçilir.
  if (model.is.suruyor || model.is.is?.durdu) return durum;

  return (
    <>
      {model.is.yeniBasladi ? durum : null}
      <Bolum baslik={t('crm:aktarim.dosyaBasligi')}>
        <p className={stiller.cumle}>{model.metinler.dosyaAciklama}</p>
        <p className={stiller.ikincilCumle}>{t('crm:aktarim.dosyaExcel')}</p>
        <p className={stiller.ikincilCumle}>{t('crm:aktarim.dosyaOzelAlan')}</p>
        <OrnekDosya liste={liste} />
        <DosyaAlani onDosya={(dosya) => void model.dosyaSec(dosya)} bekliyor={model.okunuyor} />
        <p role="status" className={stiller.cumle}>
          {model.dosyaCumlesi}
        </p>
        {model.dosyaHatasi ? <UyariKutusu>{model.dosyaHatasi}</UyariKutusu> : null}
      </Bolum>

      {model.sutunlar.length > 0 ? (
        <Bolum baslik={t('crm:aktarim.sutun.baslik')}>
          <p className={stiller.cumle} role="status">
            {model.sutunCumlesi}
          </p>
          <p className={stiller.ikincilCumle}>{t('crm:aktarim.sutun.aciklama')}</p>
          <SutunEsleme model={model} />
          {model.eslemeHatasi ? <UyariKutusu>{model.eslemeHatasi}</UyariKutusu> : null}
          {model.denetleniyor ? <YukleniyorDurumu metin={t('crm:aktarim.denetleniyor')} /> : null}
        </Bolum>
      ) : null}

      {model.satirlar.length > 0 ? (
        <>
          <Bolum baslik={t('crm:aktarim.onizlemeBasligi')}>
            <div className={stiller.cumleler}>
              {model.ozet.map((cumle) => (
                <p key={cumle} className={stiller.cumle}>
                  {cumle}
                </p>
              ))}
            </div>
            <ol className={stiller.huniAdimlari} aria-label={t('crm:aktarim.satirlar')}>
              {model.satirlar.map((satir) => (
                <li key={satir.sira} className={stiller.huniAdimi}>
                  <h3 className={stiller.kartAdi}>{satir.baslik}</h3>
                  <div className={stiller.etiketler}>
                    <DurumEtiketi durum={satir.etiket} metin={satir.durumAdi} />
                  </div>
                  {satir.ad ? <p className={stiller.cumle}>{satir.ad}</p> : null}
                  <p className={stiller.ikincilCumle}>{satir.cumle}</p>
                  {/* Sunucunun bu satırdan okuduğu özel alanlar. Kayıt sayfasındaki gibi yazar. */}
                  {satir.ozelAlanlar.length > 0 ? <Bilgiler bilgiler={satir.ozelAlanlar} /> : null}
                </li>
              ))}
            </ol>
            {model.kalanSatirlar ? (
              <EylemSatiri>
                <IkincilDugme onClick={model.hepsiniGoster}>{model.kalanSatirlar}</IkincilDugme>
              </EylemSatiri>
            ) : null}
          </Bolum>

          <Bolum baslik={t('crm:aktarim.aktarBasligi')}>
            <AktarmaFormu model={model} />
            <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
            {model.sonuc ? (
              <Link to={model.metinler.listeAdresi} className={stiller.kayitBaglantisi}>
                {model.metinler.listeyeDon}
              </Link>
            ) : null}
          </Bolum>
        </>
      ) : null}
      {/* Önceki ziyaretin sonucu yeni dosyanın altında durur. */}
      {model.is.yeniBasladi ? null : durum}
    </>
  );
}

/**
 * İçe aktarma sayfası: adaylar, kişiler ve kurumlar. Kullanıcı CSV ya da Excel dosyasını seçer,
 * sütunları ve sunucunun denetimini görür, sonra yeni kayıtları ekler. Benzeri olan ve hatalı
 * satırları sunucu eklemez.
 */
export default function IceAktarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const liste = adresinListesi(adresKimligi);
  const metinler = iceAktarmaMetinleri(t, liste);
  const izin = useIzinler();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        ust={<GeriBaglantisi adres={metinler.listeAdresi} metin={metinler.geri} />}
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {/* Yazamayan kullanıcı dosya seçemez. Formun yerine tek cümle okur. İzni sunucu verir. */}
      {izin.iceAktarabilir ? (
        <AktarmaAdimlari liste={liste} />
      ) : izin.hazir || izin.okunamadi ? (
        <IzinBilgisi
          izin={{ ...izin, saltOkur: izin.hazir }}
          tur={izin.yazabilir ? 'aktarma' : 'form'}
        />
      ) : (
        <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />
      )}
    </div>
  );
}
