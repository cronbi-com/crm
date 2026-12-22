import { aiOznitelikleri } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { BaglantiOgesi } from './parcalar/BaglantiOgesi';
import type { BaglantilarGorunumu } from './useBaglantilar';
import stiller from './Baglantilar.module.css';

/** Bağlantılar ekranının gövdesi. Yalnız çizer. Veriyi ve cümleleri ViewModel verir. */
export function Baglantilar({ v }: { v: BaglantilarGorunumu }) {
  if (v.yukleniyor) return <YukleniyorDurumu />;
  if (v.yetkiYok) return <BosDurum baslik={v.yetkiYokMetni} />;
  if (v.hata) return <HataDurumu tekrarDene={v.tekrarDene} />;
  if (v.bos) return <BosDurum baslik={v.bosBaslik} aciklama={v.bosAciklama} />;

  return (
    <div className={stiller.kok}>
      <CevapBolumu>
        <p className={stiller.cevap}>{v.cevap}</p>
      </CevapBolumu>

      {v.gorunenCumlesi ? <p className={stiller.gorunen}>{v.gorunenCumlesi}</p> : null}

      <ul className={stiller.liste} aria-label={v.listeAdi}>
        {v.satirlar.map((satir) => (
          <li key={satir.kod} {...aiOznitelikleri('baglanti-ogesi', satir.ai)}>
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

      <BilgiKutusu baslik={v.cerezBasligi}>
        <div className={stiller.cerez}>
          {v.cerezAciklamasi.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </div>
      </BilgiKutusu>
    </div>
  );
}
