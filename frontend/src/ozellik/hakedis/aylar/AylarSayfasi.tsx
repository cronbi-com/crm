import { AyMetni } from '@/katalog/AyMetni';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useTranslation } from 'react-i18next';
import { AyDurumuEtiketi } from '../parcalar/AyDurumuEtiketi';
import { hakedisAyiAi } from '../parcalar/ai';
import { useAylar, type AylarGorunumu, type AySatiri } from './useAylar';
import stiller from './AylarSayfasi.module.css';

function KazancHucresi({ satir }: { satir: AySatiri }) {
  const { kazanc } = satir;
  return (
    <span className={stiller.cumleler}>
      <span>
        {kazanc.kalip !== null && kazanc.tutar !== null ? (
          <TutarCumlesi deger={kazanc.tutar} kalip={kazanc.kalip} />
        ) : (
          kazanc.metin
        )}
      </span>
      <span className={stiller.ikincil}>{satir.durumCumlesi}</span>
    </span>
  );
}

function veriModeli(g: AylarGorunumu): VeriModeli<AySatiri> {
  return {
    sutunlar: [
      {
        anahtar: 'ay',
        baslik: g.sutunBasliklari.ay,
        deger: (s) => <AyMetni deger={s.ay} />,
        tur: 'metin',
        birincil: true,
      },
      {
        anahtar: 'durum',
        baslik: g.sutunBasliklari.durum,
        deger: (s) => <AyDurumuEtiketi durum={s.durum} odemeBicimi={s.odemeBicimi} />,
        tur: 'durum',
      },
      {
        anahtar: 'kazanc',
        baslik: g.sutunBasliklari.kazanc,
        deger: (s) => <KazancHucresi satir={s} />,
        tur: 'aciklama',
      },
      {
        anahtar: 'odeme',
        baslik: g.sutunBasliklari.odeme,
        deger: (s) => <span className={stiller.sarilir}>{s.odemeCumlesi}</span>,
        tur: 'tarih',
      },
    ],
    satirlar: g.satirlar,
    satirAnahtari: (s) => s.ay,
    satirBaglantisi: (s) => s.adres,
  };
}

function Icerik({ g }: { g: AylarGorunumu }) {
  const { t } = useTranslation();
  if (g.durum === 'yukleniyor') return <YukleniyorDurumu metin={g.yukleniyorMetni} />;
  if (g.durum === 'hata') {
    return <HataDurumu baslik={g.hataBaslik} aciklama={g.hataAciklama} tekrarDene={g.tekrarDene} />;
  }
  if (g.durum === 'bos') return <BosDurum baslik={g.bosBaslik} aciklama={g.bosAciklama} />;
  return (
    <>
      <div className={stiller.yilAlani}>
        <MarkaliSecim
          etiket={g.yilEtiketi}
          options={g.yilSecenekleri}
          value={g.yil === null ? undefined : String(g.yil)}
          onChange={g.yilSec}
        />
      </div>
      <p className={stiller.giris}>{g.girisCumlesi}</p>
      <VeriGorunumu
        model={veriModeli(g)}
        baslik={g.listeBasligi}
        satirAi={(s) => hakedisAyiAi(t, s.ay, s.ayAdi)}
      />
    </>
  );
}

/** Hakediş ayları ekranı. Yalnız çizer. Kararlar görünüm modelindedir. */
export function AylarSayfasi() {
  const g = useAylar();
  return (
    <div className={stiller.kok}>
      <SayfaBasligi baslik={g.baslik} aciklama={g.soru} />
      <p className={stiller.terim}>{g.terim}</p>
      <Icerik g={g} />
    </div>
  );
}
