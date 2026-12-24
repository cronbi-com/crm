import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { BaglantiTablosu } from './masaustu/BaglantiTablosu';
import { HuniPaneli } from './masaustu/HuniPaneli';
import { useBaglantilar } from './useBaglantilar';
import { useHuni } from './useHuni';
import stiller from './masaustu/masaustu.module.css';

/**
 * Bağlantılar ekranının masaüstü görünümü.
 * Sıra şöyledir: cevap, huni ve adım tablosu, bağlantı tablosu ve çerez bilgisi.
 * Bu dosya yalnız masaüstü kabuğunda yüklenir.
 */
export default function BaglantilarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const v = useBaglantilar();
  const h = useHuni();

  let govde: React.ReactNode;
  if (v.yukleniyor) govde = <YukleniyorDurumu />;
  else if (v.yetkiYok) govde = <BosDurum baslik={v.yetkiYokMetni} />;
  else if (v.hata) govde = <HataDurumu tekrarDene={v.tekrarDene} />;
  else if (v.bos) govde = <BosDurum baslik={v.bosBaslik} aciklama={v.bosAciklama} />;
  else {
    govde = (
      <>
        <HuniPaneli h={h} />

        <BaglantiTablosu v={v} />

        {v.dahaFazlaVar ? (
          <div>
            <IkincilDugme onClick={v.dahaFazlaGoster}>{v.etiketler.dahaFazla}</IkincilDugme>
          </div>
        ) : null}

        <BilgiKutusu baslik={v.cerezBasligi}>
          <div className={stiller.cerez}>
            {v.cerezAciklamasi.map((cumle) => (
              <p key={cumle}>{cumle}</p>
            ))}
          </div>
        </BilgiKutusu>
      </>
    );
  }

  return (
    <div className={stiller.kok}>
      <SayfaBasligi
        baslik={t(`baglantilar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`baglantilar:rotalar.${adresKimligi}.soru`)}
        ozet={
          v.yukleniyor || v.yetkiYok || v.hata || v.bos ? undefined : (
            <CevapBolumu ai={h.cevapAi} yogun>
              <p>{v.cevap}</p>
            </CevapBolumu>
          )
        }
      />
      {govde}
    </div>
  );
}
