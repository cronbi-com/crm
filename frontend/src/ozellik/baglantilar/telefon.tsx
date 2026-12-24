import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { BaglantiOgesi } from './parcalar/BaglantiOgesi';
import { HuniBolumu } from './telefon/HuniBolumu';
import { useBaglantilar } from './useBaglantilar';
import { useHuni } from './useHuni';
import stiller from './telefon/telefon.module.css';

/**
 * Bağlantılar ekranının telefon görünümü.
 * Sıra şöyledir: cevap, bağlantılar, huni ve çerez bilgisi.
 * Kişi bu ekrana bağlantısını paylaşmak için gelir. Bu yüzden bağlantı huniden önce durur.
 * Bu dosya yalnız telefon kabuğunda yüklenir.
 */
export default function BaglantilarTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const v = useBaglantilar();
  const h = useHuni();

  const baslik = (
    <SayfaBasligi
      baslik={t(`baglantilar:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`baglantilar:rotalar.${adresKimligi}.soru`)}
      ozet={
        // Tek bağlantı varsa cevap bağlantının kendisidir. Kart ilk ekranda durur.
        v.yukleniyor || v.yetkiYok || v.hata || v.bos || v.tekBaglanti ? undefined : (
          <CevapBolumu ai={h.cevapAi} yogun>
            <p>{v.cevap}</p>
          </CevapBolumu>
        )
      }
    />
  );

  let govde: React.ReactNode;
  if (v.yukleniyor) govde = <YukleniyorDurumu />;
  else if (v.yetkiYok) govde = <BosDurum baslik={v.yetkiYokMetni} />;
  else if (v.hata) govde = <HataDurumu tekrarDene={v.tekrarDene} />;
  else if (v.bos) govde = <BosDurum baslik={v.bosBaslik} aciklama={v.bosAciklama} />;
  else {
    govde = (
      <>
        {v.gorunenCumlesi ? <p className={stiller.cumle}>{v.gorunenCumlesi}</p> : null}

        <ul className={stiller.liste} aria-label={v.listeAdi}>
          {v.satirlar.map((satir) => (
            <li
              key={satir.kod}
              className={stiller.yuzey}
              {...aiOznitelikleri('baglanti-ogesi', satir.ai)}
            >
              <BaglantiOgesi
                satir={satir}
                etiketler={v.etiketler}
                anaDugme={v.tekBaglanti}
                paylasilabilir={v.paylasilabilir}
                kopyala={(kod, hedef) => void v.kopyala(kod, hedef)}
                paylas={(kod) => void v.paylas(kod)}
              />
            </li>
          ))}
        </ul>

        {v.dahaFazlaVar ? (
          <div>
            <IkincilDugme onClick={v.dahaFazlaGoster}>{v.etiketler.dahaFazla}</IkincilDugme>
          </div>
        ) : null}

        <HuniBolumu h={h} yukleniyorMetni={t('baglantilar:huni.yukleniyor')} />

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
      {baslik}
      {govde}
    </div>
  );
}
