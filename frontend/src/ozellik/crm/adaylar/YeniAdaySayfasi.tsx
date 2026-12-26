import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import stiller from '../ortak/crm.module.css';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { useAdayEkle, type FormVerisi } from '../sorgular';
import { BenzerKayitlar } from './BenzerKayitlar';
import { useBenzerOnayi } from './useBenzerOnayi';

/** Arka arkaya kayıtta aynı kalan alanlar. Örneğin fuarda bütün adayların kaynağı aynıdır. */
const KALAN_ALANLAR = ['kaynak', 'sahip_kodu'] as const;

/**
 * Yeni aday sayfası. Form sunucunun şemasından çizilir. Şirketin kendi alanları da formdadır.
 * Kayıttan önce sistem benzer kayıt arar. Benzer kayıt varsa aday eklenmez ve kayıtlar listelenir.
 * İkinci düğme adayı kaydeder ve boş form açar. Fuarda arka arkaya aday böyle eklenir.
 */
export default function YeniAdaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const ekleme = useAdayEkle();
  const onay = useBenzerOnayi();
  const [eklenen, setEklenen] = useState<{ kod: string; ad: string } | null>(null);
  const [sira, setSira] = useState(0);
  const [kalan, setKalan] = useState<FormVerisi>({});

  // Yeni form açılınca odak ilk alana gelir. Kullanıcı hemen yazmaya başlar.
  useEffect(() => {
    if (sira > 0) document.getElementById('crm-aday_ad')?.focus();
  }, [sira]);

  async function ekleVeAc(alanlar: FormVerisi, mukerrer_onayi: boolean) {
    const yeni = await ekleme.mutateAsync({ alanlar, mukerrer_onayi });
    await gezin({ to: `/crm/adaylar/${yeni.aday.kod}` });
  }

  async function ekleVeSurdur(alanlar: FormVerisi, mukerrer_onayi: boolean) {
    const { aday } = await ekleme.mutateAsync({ alanlar, mukerrer_onayi });
    setEklenen({ kod: aday.kod, ad: aday.ad });
    setKalan(
      Object.fromEntries(
        KALAN_ALANLAR.filter((ad) => alanlar[ad] !== undefined).map((ad) => [ad, alanlar[ad]]),
      ),
    );
    setSira((onceki) => onceki + 1);
  }

  return (
    <FormSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/adaylar', metin: t('crm:geri.adaylar') }}
      form="aday"
      gonderEtiketi={t('crm:yeniAday.kaydet')}
      gonder={(alanlar) => onay.denetleyipKaydet(alanlar, ekleVeAc)}
      ikinciGonder={{
        etiket: t('crm:yeniAday.kaydetVeSurdur'),
        gonder: (alanlar) => onay.denetleyipKaydet(alanlar, ekleVeSurdur),
      }}
      baslangic={kalan}
      formSirasi={sira}
      sonuc={
        <div role="status">
          {eklenen ? (
            <BilgiKutusu>
              <p className={stiller.cumle}>{t('crm:yeniAday.eklendi', { ad: eklenen.ad })}</p>
              <Link to={`/crm/adaylar/${eklenen.kod}`} className={stiller.kayitBaglantisi}>
                {t('crm:yeniAday.kaydiAcin', { ad: eklenen.ad })}
              </Link>
            </BilgiKutusu>
          ) : null}
        </div>
      }
    >
      <BenzerKayitlar
        onay={onay}
        aciklama={t('crm:yeniAday.benzerAciklama')}
        eylem={t('crm:yeniAday.yineDeEkle')}
      />
    </FormSayfasi>
  );
}
