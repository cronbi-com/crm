import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import stiller from '../ortak/crm.module.css';
import { KartEylemleri, type KartDegisimi } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import type { TalepKarti } from './model';

/** Bir destek talebinin kartı. Liste, pano ve kayıt sayfalarındaki bölüm aynı kartı kullanır. */
export function TalepKartiGorunumu({
  kart,
  seviye,
  suruklenir,
  degistir,
  durum = true,
}: {
  kart: TalepKarti;
  seviye?: 3 | 4;
  suruklenir?: boolean;
  /** Talebin durumunu panoda karttan değiştiren düğme. */
  degistir?: KartDegisimi;
  /** Yanlışsa durum etiketi çizilmez. Panoda durum zaten sütunun adıdır. */
  durum?: boolean;
}) {
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.konu}
      seviye={seviye}
      suruklenir={suruklenir}
      eylemler={
        <KartEylemleri
          ad={kart.konu}
          telefon={null}
          degistir={degistir}
          yonetim={{
            kayit: { tur: 'destek/talepler', kod: kart.kod, ad: kart.konu, surum: kart.surum },
          }}
        />
      }
    >
      <p className={stiller.ikincilCumle}>{kart.musteriCumlesi}</p>
      <div className={stiller.etiketler}>
        {durum ? <DurumEtiketi durum={kart.etiket} metin={kart.durumAdi} /> : null}
        <DurumEtiketi durum="taslak" metin={kart.oncelikAdi} />
      </div>
      <p className={stiller.cumle}>{kart.bekleyenCumlesi}</p>
      <p className={stiller.ikincilCumle}>{kart.slaCumlesi}</p>
    </KayitKarti>
  );
}
