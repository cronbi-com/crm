import { useQuery } from '@tanstack/react-query';
import { Drawer } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiHatasi, sorguAnahtari } from '@/baglanti/api';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { HataDurumu } from '@/katalog/HataDurumu';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './bugun.module.css';
import type { GunIslemi } from './useGunIslemi';

const FORM_KIMLIGI = 'bugun-takip-gorevi';

/**
 * Biten görevden sonra sıradaki takip görevini ekleyen çekmece. Kullanıcı sayfadan çıkmaz.
 * Formun alanları sunucunun görev şemasından gelir. Hata olursa yazılanlar yerinde kalır.
 */
export function TakipCekmecesi({ takip }: { takip: GunIslemi['takip'] }) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const acik = takip.satir !== null;
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const sorgu = useQuery({
    queryKey: sorguAnahtari.crmSema('gorev'),
    queryFn: async ({ signal }): Promise<unknown> => {
      const { data } = await api.GET('/crm/sema/{form}', {
        params: { path: { form: 'gorev' } },
        signal,
      });
      return data?.sema ?? null;
    },
    enabled: acik,
  });
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;

  async function kaydet(alanlar: Record<string, unknown>) {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      await takip.ekle(alanlar);
      takip.kapat();
    } catch (h) {
      setHata(h instanceof ApiHatasi ? h.mesaj : t('bugun:satir.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (!acildi) setHata(null);
  });

  return (
    <Drawer
      open={acik}
      onClose={bekliyor ? undefined : takip.kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={t('bugun:takip.baslik')}
      closable={{ 'aria-label': t('bugun:takip.kapat') }}
      keyboard={!bekliyor}
      mask={{ closable: !bekliyor }}
      {...yasam}
      classNames={{ close: stiller.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
      footer={
        sema ? (
          <div className={stiller.cekmeceAlti}>
            {hata ? (
              <p className={stiller.islemHatasi} role="alert">
                {hata}
              </p>
            ) : null}
            <AnaDugme htmlType="submit" form={FORM_KIMLIGI} loading={bekliyor}>
              {t('bugun:takip.kaydet')}
            </AnaDugme>
          </div>
        ) : null
      }
    >
      <p className={stiller.takipAciklamasi}>{t('bugun:takip.aciklama')}</p>
      {sorgu.isPending ? <YukleniyorDurumu metin={t('bugun:takip.yukleniyor')} /> : null}
      {!sorgu.isPending && !sema ? (
        <HataDurumu
          baslik={t('bugun:takip.hata')}
          tekrarDene={() => void sorgu.refetch()}
          yuzey="yok"
        />
      ) : null}
      {sema ? (
        <SemaForm
          sema={sema}
          onGonder={(alanlar) => void kaydet(alanlar)}
          gonderEtiketi={t('bugun:takip.kaydet')}
          devreDisi={bekliyor}
          formKimligi={FORM_KIMLIGI}
          gonderYeri="disari"
        />
      ) : null}
    </Drawer>
  );
}
