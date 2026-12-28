import { Drawer } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { kimlikUret } from '@/baglanti/saha';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { CEP_BICIMI, TelefonGirisi } from '@/katalog/TelefonGirisi';
import { ArrowRightIcon, UserIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { Alan } from '../../saha/KisiAlanlari';
import { telefonYanlisMi } from '../../saha/kartlar';
import { TekSecim } from '../../saha/SecimSatiri';
import { useAnaKisiYap, type KayitKisisi } from '../../sorgular';
import cekmece from '../crm.module.css';
import { hataMesaji } from '../model';
import stiller from './kisiler.module.css';

const ALAN = 'ana-kisi';

/** "En çok kiminle konuştunuz?" Not ve randevu seçilen kişi için yazılır. */
export function AnaKisiPenceresi({
  aday,
  kisiler,
  acik,
  kapat,
  bitti,
}: {
  aday: string;
  kisiler: readonly KayitKisisi[];
  acik: boolean;
  kapat: () => void;
  bitti: (ad: string) => void;
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const islem = useAnaKisiYap(aday);
  const [secili, setSecili] = useState<string>();
  const [telefon, setTelefon] = useState('');
  const [soru, setSoru] = useState<'kisi' | 'iletisim' | null>(null);
  const [istek, setIstek] = useState(kimlikUret);
  const secilebilir = kisiler.flatMap((k) => (k.kod && !k.ana ? [{ ...k, kod: k.kod }] : []));
  const kisi = secilebilir.find((k) => k.kod === secili);
  const eksik = kisi !== undefined && !kisi.telefon && !kisi.eposta;
  const telefonSorunu = telefon === '' || telefonYanlisMi(telefon);

  function sec(kod: string) {
    setSecili(kod);
    setTelefon('');
    setSoru(null);
    setIstek(kimlikUret());
    islem.reset();
  }

  async function kaydet() {
    if (!kisi) return setSoru('kisi');
    if (eksik && telefonSorunu) {
      setSoru('iletisim');
      document.getElementById(`${ALAN}-telefon`)?.focus();
      return undefined;
    }
    try {
      await islem.mutateAsync({ istek, kisi_kodu: kisi.kod, ...(eksik ? { telefon } : {}) });
    } catch {
      return undefined;
    }
    setSecili(undefined);
    return bitti(kisi.ad);
  }

  function hata(): string | null {
    if (soru === 'kisi') return t('saha:kontrol.kisiSecin');
    if (!islem.isError) return null;
    return hataMesaji(islem.error) ?? t('crm:durum.islemHatasi');
  }
  const cumle = hata();

  return (
    <Drawer
      open={acik}
      onClose={islem.isPending ? undefined : kapat}
      placement={telefonda ? 'bottom' : 'right'}
      size={telefonda ? 'auto' : 'min(100vw, 30rem)'}
      styles={telefonda ? altSayfaStilleri('icerik') : undefined}
      title={t('saha:kontrol.kiminle')}
      closable={{ 'aria-label': t('crm:islem.kapat'), disabled: islem.isPending }}
      classNames={{ close: cekmece.cekmeceKapat }}
      footer={
        <div className={stiller.alt}>
          {cumle ? (
            <p role="alert" className={stiller.hata}>
              {cumle}
            </p>
          ) : null}
          <AnaDugme
            block
            loading={islem.isPending}
            icon={<ArrowRightIcon aria-hidden size={20} />}
            onClick={() => void kaydet()}
          >
            {t('saha:kontrol.buKisiIcin')}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.form}>
        <p className={stiller.yardim}>{t('saha:kontrol.kiminleYardim')}</p>
        <TekSecim
          etiket={t('saha:kontrol.kiminle')}
          secenekler={secilebilir.map((k) => ({ kod: k.kod, ad: k.ad, simge: UserIcon }))}
          secili={secili}
          sec={sec}
        />
        {eksik ? (
          <Alan
            kimlik={ALAN}
            ad="telefon"
            etiket={t('saha:kart.telefon')}
            deger={telefon}
            hata={
              soru === 'iletisim' && telefonSorunu
                ? telefon === ''
                  ? t('saha:kontrol.iletisimYazin', { ad: kisi.ad })
                  : t('saha:telefon.yanlis')
                : null
            }
          >
            {(alan) => <TelefonGirisi {...alan} placeholder={CEP_BICIMI} onChange={setTelefon} />}
          </Alan>
        ) : null}
      </div>
    </Drawer>
  );
}
