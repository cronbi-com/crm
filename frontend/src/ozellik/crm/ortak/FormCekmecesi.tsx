import { Drawer } from 'antd';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { HataDurumu } from '@/katalog/HataDurumu';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useFormSemasiSorgusu, type FormAdi, type FormVerisi } from '../sorgular';
import stiller from './crm.module.css';
import { hataMesaji } from './model';
import { useFormOnerileri } from './useFormOnerileri';

export interface FormCekmecesiOzellikleri {
  acik: boolean;
  kapat: () => void;
  baslik: string;
  /** Formun üstündeki tek açıklama cümlesi. */
  aciklama?: string;
  /** Şeması sunucudan istenen form. */
  form: FormAdi;
  baslangic?: FormVerisi;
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
  baslik,
  aciklama,
  form,
  baslangic,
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

  async function kaydet(alanlar: FormVerisi) {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      if ((await gonder(alanlar)) !== false) kapat();
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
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
        sema={sema}
        baslangic={baslangic}
        onDegis={onDegis}
        onGonder={(alanlar) => void kaydet(alanlar)}
        gonderEtiketi={gonderEtiketi}
        oneriler={oneriler}
        devreDisi={bekliyor || mesgul}
        formKimligi={formKimligi}
        gonderYeri="disari"
      />
    );
  }

  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (!acildi) setHata(null);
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
            {hata ? (
              <p className={stiller.hataSatiri} role="alert">
                {hata}
              </p>
            ) : null}
            {/* Düğme formun dışındadır. `form` özniteliği onu forma bağlar. */}
            <AnaDugme htmlType="submit" form={formKimligi} loading={bekliyor} disabled={mesgul}>
              {gonderEtiketi}
            </AnaDugme>
          </div>
        ) : null
      }
    >
      <div className={stiller.bolum}>
        {aciklama ? <p className={stiller.cumle}>{aciklama}</p> : null}
        {ustAlan}
        {govde}
        {children}
      </div>
    </Drawer>
  );
}
