import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useGorevEkle } from '@/uygulama/hooks/useGorevYazma';
import { useGorusmeEkle, type FormVerisi, type KayitTuru } from '../sorgular';
import { FormCekmecesi } from './FormCekmecesi';
import { IslemDurumu } from './GorevListesi';
import { IzinBilgisi } from './IzinBilgisi';
import { Bolum } from './parcalar';
import { useIzinler } from './useIzinler';

export interface EkIslem {
  kimlik: string;
  /** Düğmenin metni. Fiille biter. */
  etiket: string;
  ac: () => void;
  /** İşlem sürüyorsa düğme bekler. */
  bekliyor?: boolean;
}

export type IslemFormu = 'gorusme' | 'gorev';

/** Görüşme ve görev formu. Form kaydın sayfasında başka bir yerden de açılabilir. */
export function IslemFormlari({
  kayitTuru,
  kayitKodu,
  acik,
  kapat,
  bitti,
  kapaninca,
}: {
  kayitTuru: KayitTuru;
  kayitKodu: string;
  acik: IslemFormu | null;
  kapat: () => void;
  /** Kayıttan sonra çalışır. Sonucun cümlesini alır. */
  bitti: (cumle: string) => void;
  kapaninca?: () => void;
}) {
  const { t } = useTranslation();
  const gorusme = useGorusmeEkle();
  const gorev = useGorevEkle();
  const ortak = { kapat, ...(kapaninca ? { kapaninca } : {}) };
  return (
    <>
      <FormCekmecesi
        {...ortak}
        acik={acik === 'gorusme'}
        baslik={t('crm:islem.gorusmeBasligi')}
        form="gorusme"
        gonderEtiketi={t('crm:islem.gorusmeKaydet')}
        gonder={async (alanlar: FormVerisi) => {
          await gorusme.mutateAsync({ kayit_turu: kayitTuru, kayit_kodu: kayitKodu, alanlar });
          bitti(t('crm:islem.gorusmeKaydedildi'));
        }}
      />
      <FormCekmecesi
        {...ortak}
        acik={acik === 'gorev'}
        baslik={t('crm:islem.gorevBasligi')}
        form="gorev"
        gonderEtiketi={t('crm:islem.gorevKaydet')}
        gonder={async (alanlar: FormVerisi) => {
          await gorev.mutateAsync({ kayit_turu: kayitTuru, kayit_kodu: kayitKodu, alanlar });
          bitti(t('crm:islem.gorevEklendi'));
        }}
      />
    </>
  );
}

export interface KayitIslemleriOzellikleri {
  kayitTuru: KayitTuru;
  kayitKodu: string;
  /** Kayda özel ek işlemler. Örneğin "Fırsata dönüştürün". */
  ekIslemler?: readonly EkIslem[];
  /** Ek işlemlerin sonucu. Görüşme ve görev sonucu bu parçada tutulur. */
  ekSonuc?: string | null;
  /** Kayıt kapalıysa görüşme ve görev eklenmez. */
  kapali?: boolean;
  /** Görüşme başka bir alanda kaydediliyorsa yanlıştır. O zaman ikinci bir görüşme düğmesi çizilmez. */
  gorusmeDugmesi?: boolean;
  /** Ek işlemin düğmelerin altında duran ayrıntısı. Örneğin randevu bağlantısının adresi. */
  children?: ReactNode;
}

/**
 * Kaydın günlük işlemleri: görüşme kaydetme ve görev ekleme.
 * Her işlem ikincil bir düğmedir ve kendi çekmecesinde açılır.
 * Böylece sayfada tek ana düğme kalır ve form kendi ekranında durur.
 * İşlemin sonucu yalın bir cümleyle yazar. Ekran okuyucu cümleyi kendiliğinden okur.
 * Kullanıcı kayda yazamıyorsa düğmeler çizilmez. Yerine "Bu kaydı yalnız görebilirsiniz." yazar.
 */
export function KayitIslemleri({
  kayitTuru,
  kayitKodu,
  ekIslemler = [],
  ekSonuc = null,
  kapali = false,
  gorusmeDugmesi = true,
  children,
}: KayitIslemleriOzellikleri) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState<IslemFormu | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const izin = useIzinler();

  // Yazamayan kullanıcı düğmelerin yerine tek cümle okur. İzni sunucu verir.
  if (!izin.yazabilir) return <IzinBilgisi izin={izin} />;
  if (kapali && ekIslemler.length === 0) return null;

  return (
    <Bolum baslik={t('crm:islem.baslik')}>
      <EylemSatiri>
        {kapali ? null : (
          <>
            {gorusmeDugmesi ? (
              <IkincilDugme onClick={() => setAcik('gorusme')}>
                {t('crm:islem.gorusme')}
              </IkincilDugme>
            ) : null}
            <IkincilDugme onClick={() => setAcik('gorev')}>{t('crm:islem.gorev')}</IkincilDugme>
          </>
        )}
        {ekIslemler.map((islem) => (
          <IkincilDugme key={islem.kimlik} loading={islem.bekliyor ?? false} onClick={islem.ac}>
            {islem.etiket}
          </IkincilDugme>
        ))}
      </EylemSatiri>
      <IslemDurumu sonuc={ekSonuc ?? sonuc} hata={null} />
      {children}
      <IslemFormlari
        kayitTuru={kayitTuru}
        kayitKodu={kayitKodu}
        acik={acik}
        kapat={() => setAcik(null)}
        bitti={setSonuc}
      />
    </Bolum>
  );
}
