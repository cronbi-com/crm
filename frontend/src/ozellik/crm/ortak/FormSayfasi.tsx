import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { IKINCI_GONDER_OZNITELIGI, jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useFormSemasiSorgusu, type FormAdi, type FormVerisi } from '../sorgular';
import stiller from './crm.module.css';
import { IzinBilgisi } from './IzinBilgisi';
import { hataMesaji } from './model';
import { AltCubukluSayfa, CubukSatiri, SabitAnaEylem } from './altCubuk/AltEylemCubugu';
import { useFormOnerileri } from './useFormOnerileri';
import { useFirsatIzinleri, useIzinler } from './useIzinler';

export interface FormSayfasiOzellikleri {
  baslik: string;
  soru: string;
  geri: { adres: string; metin: string };
  form: FormAdi;
  gonderEtiketi: string;
  /** Formu gönderir. Sayfa başarıdan sonra kendi yönlendirmesini yapar. */
  gonder: (alanlar: FormVerisi) => Promise<unknown>;
  /** İkinci düğme aynı formu başka bir iş için gönderir. Örneğin "Kaydedin ve yeni aday ekleyin". */
  ikinciGonder?: { etiket: string; gonder: (alanlar: FormVerisi) => Promise<unknown> };
  /** Formun ilk değerleri. */
  baslangic?: FormVerisi;
  /** Değer değişince form baştan kurulur. Sayfa arka arkaya kayıt ekliyorsa kullanılır. */
  formSirasi?: number;
  /** Formun üstündeki sonuç. Örneğin az önce eklenen kayıt. */
  sonuc?: ReactNode;
  /** Sayfanın kendi işi sürüyor. O sırada form değişmez ve gönderilmez. */
  mesgul?: boolean;
  /** Her değişiklikte formun canlı değeri. Değer doğrulanmamıştır. */
  onDegis?: (alanlar: FormVerisi) => void;
  /** Formun üstünde duran bilgi. Örneğin kopyalanan teklifin numarası. */
  bilgi?: ReactNode;
  /**
   * Gönder düğmesinin hemen önünde duran bilgi. Örneğin teklifin toplamı.
   * Verilirse düğme sayfanın sonuna iner. Kullanıcı `children` içeriğini de düğmeden önce okur.
   */
  gonderOncesi?: ReactNode;
  /** Formun altındaki ek içerik. Örneğin benzer kayıt uyarısı. */
  children?: ReactNode;
}

/**
 * Yeni kayıt sayfasının iskeleti. Form kendi adresinde açılır ve geri tuşu listeye döner.
 * Alanları sunucunun şeması belirler. Gönder düğmesi sayfanın tek ana düğmesidir.
 */
export function FormSayfasi({
  baslik,
  soru,
  geri,
  form,
  gonderEtiketi,
  gonder,
  ikinciGonder,
  baslangic,
  formSirasi = 0,
  sonuc,
  mesgul = false,
  onDegis,
  bilgi,
  gonderOncesi,
  children,
}: FormSayfasiOzellikleri) {
  const { t } = useTranslation();
  const kayitIzni = useIzinler();
  const firsatIzni = useFirsatIzinleri();
  // Fırsatı ve teklifi yazma izni öteki kayıtlardan ayrıdır.
  const izin = form === 'firsat' || form === 'teklif' ? firsatIzni : kayitIzni;
  // Yazamayan kullanıcı için şema istenmez. Form yerine tek cümle çizilir.
  const sorgu = useFormSemasiSorgusu(form, izin.yazabilir);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const oneriler = useFormOnerileri(sorgu.data);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;

  async function kaydet(alanlar: FormVerisi, isle = gonder) {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      await isle(alanlar);
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  // Telefonda gönder düğmesi alt çubuktadır. Form uzun olsa da düğme ve hata cümlesi görünür.
  const formAcik = izin.yazabilir && sema !== null;
  const cubukta = useYerlesim() === 'telefon' && formAcik;
  const sonda = !cubukta && formAcik && gonderOncesi !== undefined;
  const formKimligi = `crm-${form}`;
  const hataSatiri = (
    <p className={stiller.hataSatiri} role="alert">
      {hata}
    </p>
  );

  /* Düğme formun dışındadır. `form` özniteliği onu forma bağlar. */
  const disDugme = (
    <AnaDugme htmlType="submit" form={formKimligi} loading={bekliyor} disabled={mesgul}>
      {gonderEtiketi}
    </AnaDugme>
  );

  let govde: ReactNode;
  if (izin.saltOkur || izin.okunamadi) govde = <IzinBilgisi izin={izin} tur="form" />;
  else if (sorgu.isPending) govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  else if (!sema) {
    govde = (
      <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={() => void sorgu.refetch()} />
    );
  } else {
    govde = (
      <section className={`${stiller.yuzey} ${stiller.formYuzeyi}`} aria-label={baslik}>
        <SemaForm
          key={formSirasi}
          sema={sema}
          baslangic={baslangic}
          onDegis={onDegis}
          onGonder={(alanlar) => void kaydet(alanlar)}
          gonderEtiketi={gonderEtiketi}
          oneriler={oneriler}
          ikinciGonder={
            ikinciGonder
              ? {
                  etiket: ikinciGonder.etiket,
                  onGonder: (alanlar) => void kaydet(alanlar, ikinciGonder.gonder),
                }
              : undefined
          }
          devreDisi={bekliyor || mesgul}
          formKimligi={formKimligi}
          gonderYeri={cubukta || sonda ? 'disari' : 'form'}
        />
        {/* Çubukta tek düğme vardır. İkinci düğme telefonda formun sonundadır. */}
        {cubukta && ikinciGonder ? (
          <IkincilDugme
            block
            htmlType="submit"
            form={formKimligi}
            disabled={bekliyor || mesgul}
            {...{ [IKINCI_GONDER_OZNITELIGI]: '' }}
          >
            {ikinciGonder.etiket}
          </IkincilDugme>
        ) : null}
      </section>
    );
  }

  return (
    <AltCubukluSayfa geri={geri} className={stiller.sayfa}>
      {(ust) => (
        <>
          <SayfaBasligi baslik={baslik} aciklama={soru} ust={ust} />
          <div className={stiller.kayit}>
            {sonuc}
            {izin.yazabilir ? bilgi : null}
            {govde}
            {hata && !cubukta && !sonda ? hataSatiri : null}
            {izin.yazabilir ? children : null}
            {sonda ? (
              <div className={stiller.cumleler}>
                {hata ? hataSatiri : null}
                {gonderOncesi}
                <EylemSatiri>{disDugme}</EylemSatiri>
              </div>
            ) : null}
          </div>
          {cubukta ? (
            <SabitAnaEylem>
              {hata ? hataSatiri : null}
              {gonderOncesi === undefined ? (
                disDugme
              ) : (
                <CubukSatiri>
                  {gonderOncesi}
                  {disDugme}
                </CubukSatiri>
              )}
            </SabitAnaEylem>
          ) : null}
        </>
      )}
    </AltCubukluSayfa>
  );
}
