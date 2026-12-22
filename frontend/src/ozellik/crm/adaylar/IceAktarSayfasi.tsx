import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { Bolum, GeriBaglantisi } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import { useFormSemasiSorgusu } from '../sorgular';
import { useIceAktarma, type IceAktarmaModeli } from './useIceAktarma';

function AktarmaFormu({ model }: { model: IceAktarmaModeli }) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu('ice-aktar');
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
        gonderEtiketi={t('crm:aktarim.aktar')}
        devreDisi={!model.aktarilabilir || model.bekliyor}
        formKimligi="crm-ice-aktar"
      />
    </section>
  );
}

/**
 * "Adayları içe aktarın" sayfası. Kullanıcı CSV dosyasını seçer, sunucunun denetimini görür,
 * sonra yeni adayları ekler. Benzeri olan ve hatalı satırları sunucu eklemez.
 */
export default function IceAktarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useIceAktarma();
  const girdi = useRef<HTMLInputElement>(null);
  const izin = useIzinler();
  const baslik = (
    <SayfaBasligi
      ust={<GeriBaglantisi adres="/crm/adaylar" metin={t('crm:geri.adaylar')} />}
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
    />
  );

  // Yazamayan kullanıcı dosya seçemez. Formun yerine tek cümle okur. İzni sunucu verir.
  if (!izin.yazabilir) {
    return (
      <div className={stiller.sayfa}>
        {baslik}
        {izin.hazir || izin.okunamadi ? (
          <IzinBilgisi izin={izin} tur="form" />
        ) : (
          <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />
        )}
      </div>
    );
  }

  return (
    <div className={stiller.sayfa}>
      {baslik}

      <Bolum baslik={t('crm:aktarim.dosyaBasligi')}>
        <p className={stiller.cumle}>{t('crm:aktarim.dosyaAciklama')}</p>
        <p className={stiller.ikincilCumle}>{t('crm:aktarim.dosyaExcel')}</p>
        {/* Dosya girdisi ekranda görünmez. Düğme girdiyi açar. Ekran okuyucu girdinin etiketini okur. */}
        <input
          ref={girdi}
          type="file"
          accept=".csv,text/csv"
          aria-label={t('crm:aktarim.dosyaEtiketi')}
          tabIndex={-1}
          className={stiller.gorselGizli}
          onChange={(olay) => {
            void model.dosyaSec(olay.target.files?.[0] ?? null);
            olay.target.value = '';
          }}
        />
        <div className={stiller.eylemler}>
          <IkincilDugme loading={model.denetleniyor} onClick={() => girdi.current?.click()}>
            {t('crm:aktarim.dosyaSec')}
          </IkincilDugme>
        </div>
        <p role="status" className={stiller.cumle}>
          {model.dosyaCumlesi}
        </p>
        {model.dosyaHatasi ? <UyariKutusu>{model.dosyaHatasi}</UyariKutusu> : null}
      </Bolum>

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
                </li>
              ))}
            </ol>
          </Bolum>

          <Bolum baslik={t('crm:aktarim.aktarBasligi')}>
            <AktarmaFormu model={model} />
            <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
            {model.sonuc ? (
              <Link to="/crm/adaylar" className={stiller.kayitBaglantisi}>
                {t('crm:aktarim.listeyeDon')}
              </Link>
            ) : null}
          </Bolum>
        </>
      ) : null}
    </div>
  );
}
