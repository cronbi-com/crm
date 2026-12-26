import { Drawer } from 'antd';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { HataDurumu } from '@/katalog/HataDurumu';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useFormSemasiSorgusu, type FormAdi, type FormVerisi } from '../sorgular';
import stiller from './crm.module.css';
import { hataMesaji } from './model';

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
  /** Formu gönderir. Başarılı olursa çekmece kapanır. Hata olursa çekmece açık kalır. */
  gonder: (alanlar: FormVerisi) => Promise<unknown>;
  /** Yanlışsa form ve gönder düğmesi çizilmez. Örneğin kullanıcı önce kaydı seçer. */
  hazir?: boolean;
  /** Formun üstündeki ek alan. Örneğin kaydı seçme kutusu. */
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
  children,
}: FormCekmecesiOzellikleri) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const sorgu = useFormSemasiSorgusu(form, acik);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  const formKimligi = `crm-${form}`;

  async function kaydet(alanlar: FormVerisi) {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      await gonder(alanlar);
      kapat();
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
        onGonder={(alanlar) => void kaydet(alanlar)}
        gonderEtiketi={gonderEtiketi}
        devreDisi={bekliyor}
        formKimligi={formKimligi}
        gonderYeri="disari"
      />
    );
  }

  return (
    <Drawer
      open={acik}
      onClose={bekliyor ? undefined : kapat}
      afterOpenChange={(acildi) => {
        if (!acildi) setHata(null);
      }}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={baslik}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      keyboard={!bekliyor}
      mask={{ closable: !bekliyor }}
      destroyOnHidden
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
            <AnaDugme htmlType="submit" form={formKimligi} loading={bekliyor}>
              {gonderEtiketi}
            </AnaDugme>
          </div>
        ) : null
      }
    >
      <div className={stiller.bolum}>
        {aciklama ? <p className={stiller.cumle}>{aciklama}</p> : null}
        {children}
        {govde}
      </div>
    </Drawer>
  );
}
