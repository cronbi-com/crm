import { Drawer } from 'antd';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { FloppyDiskIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { kartliMi } from '../../saha/kartlar';
import { CekimIletileri, KisininKarti } from '../../saha/KartYuzleri';
import { OkumaCumlesi } from '../../saha/CekilenKartlar';
import { useDenetim, useKisiAlanlari } from '../../saha/KisiAlanlari';
import cekmece from '../crm.module.css';
import stiller from './kisiler.module.css';
import { useKisiYazma, type KisiKaydi } from './useKisiYazma';

interface Ozellikler {
  kayit: KisiKaydi;
  /** Kişisi yazılmamış kart. `null` ise yeni kişi eklenir. */
  kart: Sema<'CrmKartvizit'> | null;
  bitti: (sonuc: { ad: string; yeni: boolean }) => void;
}

/** Kişinin kartı ve bilgileri. Kart çekilince alanlar dolar, kart yoksa kişi yazar. */
function KisiFormu({ kayit, kart, bitti, acik, kapat }: Ozellikler & PencereOzellikleri) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const yazma = useKisiYazma(kayit, kart);
  const { model, kisi } = yazma;
  const denetim = useDenetim(kisi, true, false);
  const alanlar = useKisiAlanlari(model, kisi, denetim.kimlik, denetim.hatalar);

  async function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (!denetim.tamam) denetim.goster();
    else if (!yazma.yeniDoldu()) {
      const sonuc = await yazma.kaydet();
      if (sonuc) bitti(sonuc);
    }
  }

  return (
    <Drawer
      open={acik}
      onClose={yazma.bekliyor ? undefined : kapat}
      keyboard={!yazma.bekliyor}
      mask={{ closable: !yazma.bekliyor }}
      placement={telefonda ? 'bottom' : 'right'}
      size={telefonda ? 'auto' : 'min(100vw, 30rem)'}
      styles={telefonda ? altSayfaStilleri('icerik') : undefined}
      title={t(kart ? 'saha:kontrol.kisiyiYazin' : 'kayitkisileri:ekle')}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      classNames={{ close: cekmece.cekmeceKapat }}
      footer={
        <div className={stiller.alt}>
          {yazma.hata ? (
            <p role="alert" className={stiller.hata}>
              {yazma.hata}
            </p>
          ) : null}
          <AnaDugme
            block
            loading={yazma.bekliyor}
            icon={<FloppyDiskIcon aria-hidden size={20} />}
            onClick={() => void gonder()}
          >
            {t('kayitkisileri:kaydet')}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.form}>
        <CekimIletileri model={model} />
        {yazma.fotografYok ? (
          <p role="alert" className={stiller.hata}>
            {t('kayitkisileri:fotografAcilamadi')}
          </p>
        ) : null}
        <KisininKarti model={model} kisi={kisi} />
        {kartliMi(kisi) ? (
          <OkumaCumlesi model={model} form />
        ) : yazma.okuyorMu && !kart ? (
          <p className={stiller.yardim}>
            {t('saha:okuma.bilgi')} {t('kartvizit:saklama')}
          </p>
        ) : null}
        <form className={stiller.alanlar} onSubmit={(olay) => void gonder(olay)} {...alanlar.form}>
          {alanlar.ad}
          {alanlar.telefon}
          {alanlar.unvan}
          {alanlar.eposta}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
      </div>
    </Drawer>
  );
}

interface PencereOzellikleri {
  acik: boolean;
  kapat: () => void;
}

/** Kişi yazma penceresi. Yanlışlıkla kapanırsa yazılanlar durur, yeniden açınca geri gelir. */
export function KisiPenceresi(ozellikler: Ozellikler & PencereOzellikleri) {
  return <KisiFormu {...ozellikler} />;
}
