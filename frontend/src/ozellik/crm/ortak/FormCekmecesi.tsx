import { Drawer } from 'antd';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useFormSemasiSorgusu, type FormAdi, type FormVerisi } from '../sorgular';
import stiller from './crm.module.css';
import { alanAdi, alanDegeri, birlestir } from './kayitBirlestir';
import { yazmaHatasi } from './model';
import { satiriAcanaOdaklan } from './silme/depo';
import type { AcilisKaydi } from './useAcilisKaydi';
import { useFormOnerileri } from './useFormOnerileri';

export interface FormCekmecesiOzellikleri {
  acik: boolean;
  kapat: () => void;
  /** Çekmece bütünüyle kapanınca çalışır. Açan düğme kalktıysa sayfa odağı buradan yerleştirir. */
  kapaninca?: () => void;
  baslik: string;
  /** Formun üstündeki tek açıklama cümlesi. */
  aciklama?: string;
  /** Şeması sunucudan istenen form. */
  form: FormAdi;
  baslangic?: FormVerisi;
  /**
   * Var olan kaydın düzenleme formu bunu verir: `useAcilisKaydi`. İlk değerler ve sürüm oradan gelir.
   * Kayıt form açıkken değiştiyse çekmece bunu yazar ve yeni bilgileri getirme düğmesini gösterir.
   */
  acilis?: AcilisKaydi;
  /** Gönder düğmesinin metni. Fiille biter. */
  gonderEtiketi: string;
  /**
   * Formu gönderir. Başarılı olursa çekmece kapanır. Hata olursa çekmece açık kalır.
   * `false` dönerse de açık kalır. Örneğin kullanıcının önce benzer kayıtlara bakması gerekir.
   */
  gonder: (alanlar: FormVerisi) => Promise<unknown>;
  /** Yanlışsa form ve gönder düğmesi çizilmez. Örneğin kullanıcı önce kaydı seçer. */
  hazir?: boolean;
  /** Formun üstündeki ek alan. Örneğin kaydı seçme kutusu. */
  ustAlan?: ReactNode;
  /** Her değişiklikte formun canlı değeri. Değer doğrulanmamıştır. */
  onDegis?: (alanlar: FormVerisi) => void;
  /** Çekmecenin kendi işi sürüyor. O sırada form değişmez ve gönderilmez. */
  mesgul?: boolean;
  /** Formun altındaki ek içerik. Örneğin benzer kayıt uyarısı. */
  children?: ReactNode;
}

/** Kayıt form açıkken değişince alt satırda yazan cümle. */
export function eskimeCumlesi(
  t: TFunction,
  { bulunamadi, okunamadi }: Pick<AcilisKaydi, 'bulunamadi' | 'okunamadi'>,
): string {
  if (bulunamadi) return t('crm:islem.yeniBulunamadi');
  return okunamadi ? t('crm:islem.yeniOkunamadi') : t('crm:islem.eskidi');
}

/**
 * Şemadan çizilen formun çekmecesi. Telefonda alttan, masaüstünde sağdan açılır.
 * Formun alanlarını sunucunun şeması belirler. Şirketin kendi alanları da böyle gelir.
 * Çekmece kapanınca odak onu açan düğmeye döner. Gönderim sürerken çekmece kapanmaz.
 * Gönder düğmesi çekmecenin sabit alt alanındadır. Form uzun olsa da düğme kaydırmadan görünür.
 * Hata olursa form ve yazılanlar yerinde kalır. Sunucunun cümlesi düğmenin üstünde görünür.
 */
export function FormCekmecesi({
  acik,
  kapat,
  kapaninca,
  baslik,
  aciklama,
  form,
  baslangic: ilkDegerler,
  acilis,
  gonderEtiketi,
  gonder,
  hazir = true,
  ustAlan,
  onDegis,
  mesgul = false,
  children,
}: FormCekmecesiOzellikleri) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const sorgu = useFormSemasiSorgusu(form, acik);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const oneriler = useFormOnerileri(sorgu.data);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  const formKimligi = `crm-${form}`;
  const baslangic = acilis ? acilis.baslangic : ilkDegerler;
  const formSirasi = acilis?.sira ?? 0;

  /** Formda şu an yazanlar. Kullanıcı henüz dokunmadıysa ilk değerlerdir. */
  const canli = useRef<{ sira: number; degerler: FormVerisi } | null>(null);
  const formdakiler = () =>
    canli.current?.sira === formSirasi ? canli.current.degerler : (baslangic ?? {});
  const yenilenme = acilis?.yenilenme ?? null;
  const bilgi = useRef<HTMLDivElement>(null);

  // Yeni bilgiler okununca form yeniden kurulur. Kullanıcının yazdıkları yeni forma taşınır.
  const yeniKayit = acilis?.yeni ?? null;
  useEffect(() => {
    if (!yeniKayit || !acilis || !sema) return;
    acilis.dayandir(
      yeniKayit,
      birlestir(sema, acilis.taban ?? {}, formdakiler(), yeniKayit.degerler),
    );
    // Yalnız yeni kayıt gelince çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yeniKayit]);
  // Basılan düğme kaybolur. Odak ne olduğunu yazan kutuya gider.
  useEffect(() => {
    if (yenilenme) bilgi.current?.focus();
  }, [yenilenme]);

  async function kaydet(alanlar: FormVerisi) {
    if (bekliyor || acilis?.eskidi) return;
    setBekliyor(true);
    setHata(null);
    try {
      if ((await gonder(alanlar)) !== false) kapat();
    } catch (h) {
      if (!acilis?.eskidiMi(h)) setHata(yazmaHatasi(t, h));
    } finally {
      setBekliyor(false);
    }
  }

  let govde: ReactNode;
  if (!hazir) govde = null;
  else if (sorgu.isPending) govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  else if (!sema) {
    govde = (
      <HataDurumu
        baslik={t('crm:islem.semaHatasi')}
        tekrarDene={() => void sorgu.refetch()}
        yuzey="yok"
      />
    );
  } else {
    govde = (
      <SemaForm
        key={formSirasi}
        sema={sema}
        baslangic={baslangic}
        onDegis={(alanlar) => {
          canli.current = { sira: formSirasi, degerler: alanlar };
          onDegis?.(alanlar);
        }}
        onGonder={(alanlar) => void kaydet(alanlar)}
        gonderEtiketi={gonderEtiketi}
        oneriler={oneriler}
        devreDisi={bekliyor || mesgul || acilis?.okunuyor}
        formKimligi={formKimligi}
        gonderYeri="disari"
      />
    );
  }

  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (acildi) return;
    setHata(null);
    // Form telefonda satırın "İşlemler" penceresinden açıldıysa o pencerenin düğmesi artık yoktur.
    if (document.activeElement === document.body) satiriAcanaOdaklan();
    kapaninca?.();
  });

  return (
    <Drawer
      open={acik}
      onClose={bekliyor ? undefined : kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={baslik}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      keyboard={!bekliyor}
      mask={{ closable: !bekliyor }}
      {...yasam}
      classNames={{ close: stiller.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
      footer={
        sema && hazir ? (
          <div className={stiller.cekmeceAlti}>
            {/* İki düğme aynı yerdedir. Kaydet basılınca kaybolmaz, odak yeni düğmede kalır. */}
            {acilis?.eskidi ? (
              <>
                <p className={stiller.hataSatiri} role="alert">
                  {eskimeCumlesi(t, acilis)}
                </p>
                <AnaDugme loading={acilis.okunuyor} onClick={() => void acilis.getir()}>
                  {t('crm:islem.yeniGetir')}
                </AnaDugme>
              </>
            ) : (
              <>
                {hata ? (
                  <p className={stiller.hataSatiri} role="alert">
                    {hata}
                  </p>
                ) : null}
                {/* Düğme formun dışındadır. `form` özniteliği onu forma bağlar. */}
                <AnaDugme htmlType="submit" form={formKimligi} loading={bekliyor} disabled={mesgul}>
                  {gonderEtiketi}
                </AnaDugme>
              </>
            )}
          </div>
        ) : null
      }
    >
      <div className={stiller.bolum}>
        {aciklama ? <p className={stiller.cumle}>{aciklama}</p> : null}
        {yenilenme && sema ? (
          <div ref={bilgi} tabIndex={-1} data-parca="kayit-yenilendi">
            <BilgiKutusu baslik={t('crm:islem.yeniGeldi')} aiDugmesi={false}>
              <div className={stiller.cumleler}>
                {yenilenme.yenilenen.length > 0 ? (
                  <p className={stiller.cumle}>
                    {t('crm:islem.yenilenen', {
                      alanlar: yenilenme.yenilenen.map((ad) => alanAdi(sema, ad)).join(', '),
                    })}
                  </p>
                ) : null}
                {yenilenme.cakisan.map((ad) => {
                  const alan = alanAdi(sema, ad);
                  const deger = alanDegeri(t, sema, ad, acilis?.taban?.[ad]);
                  return (
                    <div key={ad} className={stiller.cumleler}>
                      <p className={stiller.cumle}>
                        {deger
                          ? t('crm:islem.cakisan', { alan, deger })
                          : t('crm:islem.cakisanBos', { alan })}
                      </p>
                      <IkincilDugme
                        aria-label={t('crm:islem.kayittakiAdi', { alan })}
                        onClick={() => acilis?.kayittakiniKullan(ad, formdakiler())}
                      >
                        {t('crm:islem.kayittaki')}
                      </IkincilDugme>
                    </div>
                  );
                })}
                <p className={stiller.cumle}>{t('crm:islem.yeniSonra')}</p>
              </div>
            </BilgiKutusu>
          </div>
        ) : null}
        {ustAlan}
        {govde}
        {children}
      </div>
    </Drawer>
  );
}
