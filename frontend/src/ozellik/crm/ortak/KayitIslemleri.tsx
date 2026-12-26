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
  const gorusme = useGorusmeEkle();
  const gorev = useGorevEkle();
  const [acik, setAcik] = useState<'gorusme' | 'gorev' | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const izin = useIzinler();

  async function gorusmeEkle(alanlar: FormVerisi) {
    await gorusme.mutateAsync({ kayit_turu: kayitTuru, kayit_kodu: kayitKodu, alanlar });
    setSonuc(t('crm:islem.gorusmeKaydedildi'));
  }

  async function gorevEkle(alanlar: FormVerisi) {
    await gorev.mutateAsync({ kayit_turu: kayitTuru, kayit_kodu: kayitKodu, alanlar });
    setSonuc(t('crm:islem.gorevEklendi'));
  }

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
      <FormCekmecesi
        acik={acik === 'gorusme'}
        kapat={() => setAcik(null)}
        baslik={t('crm:islem.gorusmeBasligi')}
        form="gorusme"
        gonderEtiketi={t('crm:islem.gorusmeKaydet')}
        gonder={gorusmeEkle}
      />
      <FormCekmecesi
        acik={acik === 'gorev'}
        kapat={() => setAcik(null)}
        baslik={t('crm:islem.gorevBasligi')}
        form="gorev"
        gonderEtiketi={t('crm:islem.gorevKaydet')}
        gonder={gorevEkle}
      />
    </Bolum>
  );
}
