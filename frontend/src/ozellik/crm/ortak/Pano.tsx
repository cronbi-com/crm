import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './crm.module.css';
import { IslemDurumu } from './GorevListesi';
import { KartCekmecesi, KartSecenekleri } from './kart/KartCekmecesi';
import type { KartDegisimi } from './kart/KartEylemleri';
import { useKartCekmecesi } from './kart/useKartCekmecesi';
import { PanoKaydirma } from './PanoKaydirma';
import { DahaFazla } from './Sayfali';
import {
  SAYFA_BOYUTU,
  useAdresAnahtari,
  useSayfalama,
  type SayfalamaTuru,
  type UzakListe,
} from './useSayfalama';

/** Sürüklenen kartın tarayıcıya verilen veri türü. */
const SURUKLEME_TURU = 'application/x-crm-kart';

/** Fare ya da kalem gibi ince işaretçi var mı? Dokunmatik ekranda kart sürüklenmez. */
function useInceIsaretci(): boolean {
  const [ince, setInce] = useState(false);
  useEffect(() => {
    const sorgu = window.matchMedia('(pointer: fine)');
    const guncelle = () => setInce(sorgu.matches);
    guncelle();
    sorgu.addEventListener('change', guncelle);
    return () => sorgu.removeEventListener('change', guncelle);
  }, []);
  return ince;
}

export interface PanoSutunu<K extends { kod: string }> {
  kod: string;
  ad: string;
  /** Sütunun başlığının altındaki cümleler. Örneğin kaç kayıt olduğu. Sayıyı sunucu verir. */
  cumleler: ReactNode;
  kartlar: readonly K[];
  /** Yanlışsa bu sütunun kartları sürüklenmez. Varsayılan doğrudur. */
  kartlarTasinir?: boolean;
  /** Sütunun geri kalan kartları sunucudaysa verilir. */
  uzak?: UzakListe;
}

export interface PanoTasima {
  /** Kartı başka sütuna taşır. Taşımayı sunucu yapar ve kuralı sunucu uygular. */
  tasi: (kartKodu: string, kaynakSutun: string, hedefSutun: string) => void;
  bekliyor: boolean;
  sonuc: string | null;
  hata: string | null;
  /** Sürüklemeyi anlatan cümle. Yalnız sürükleme açıkken görünür. */
  ipucu: string;
  /** Karttaki düğmenin yazısı. Verilmezse "Taşıyın" yazar. */
  dugme?: string;
  /**
   * Karttaki düğme kendi penceresini açar. Örneğin aday panosu durum seçimini açar.
   * Verilmezse pano, sütunlarını listeleyen ortak pencereyi açar.
   */
  ac?: (kartKodu: string, ad: string) => void;
}

export interface PanoOzellikleri<K extends { kod: string }> {
  /** Panonun erişilebilir adı. */
  etiket: string;
  sutunlar: readonly PanoSutunu<K>[];
  /** Karttaki kaydın türü. Sütunun sayaç cümlesi bu türle kurulur. */
  tur: SayfalamaTuru;
  /**
   * Kartı `<li data-kod>` olarak çizer. Sürüklenebiliyorsa ikinci değer doğrudur.
   * Üçüncü değer kartın yerini sürüklemeden değiştiren düğmedir. Kart onu `KartEylemleri` ile çizer.
   */
  kartCiz: (kart: K, suruklenir: boolean, degistir?: KartDegisimi) => ReactNode;
  /** Verilmezse kartlar sürüklenmez. */
  tasima?: PanoTasima;
}

interface Surukleme {
  acik: boolean;
  suruklenen: { kod: string; sutun: string } | null;
  basla: (kart: { kod: string; sutun: string }) => void;
  bitir: () => void;
  birak: (sutun: string) => void;
}

function Sutun<K extends { kod: string }>({
  sutun,
  surukleme,
  kartCiz,
  tur,
  anahtar,
  degisim,
}: {
  sutun: PanoSutunu<K>;
  surukleme: Surukleme;
  kartCiz: PanoOzellikleri<K>['kartCiz'];
  tur: SayfalamaTuru;
  anahtar: string;
  /** Kartın yerini değiştiren düğme. Kart taşınamıyorsa yoktur. */
  degisim: (kartKodu: string) => KartDegisimi | undefined;
}) {
  const kimlik = `crm-asama-${sutun.kod}`;
  const [hedef, setHedef] = useState(false);
  const kap = useRef<HTMLElement>(null);
  // Her sütun kendi ilk sayfasını çizer ve kendi düğmesiyle açılır.
  const sayfalama = useSayfalama({
    satirlar: sutun.kartlar,
    kodu: (kart) => kart.kod,
    boyut: SAYFA_BOYUTU.panoKarti,
    tur,
    anahtar,
    uzak: sutun.uzak,
  });
  const birakilabilir = surukleme.acik && surukleme.suruklenen !== null;
  const tasinir = surukleme.acik && sutun.kartlarTasinir !== false;

  function kartBul(olay: DragEvent<HTMLElement>): K | undefined {
    const oge = (olay.target as HTMLElement).closest<HTMLElement>('li[data-kod]');
    return sutun.kartlar.find((kart) => kart.kod === oge?.dataset.kod);
  }

  return (
    <section
      ref={kap}
      className={stiller.asama}
      aria-labelledby={kimlik}
      data-asama={sutun.kod}
      data-hedef={hedef && birakilabilir ? 'evet' : undefined}
      onDragStart={(olay) => {
        const kart = kartBul(olay);
        if (!surukleme.acik || !kart) return;
        olay.dataTransfer.setData(SURUKLEME_TURU, kart.kod);
        olay.dataTransfer.effectAllowed = 'move';
        surukleme.basla({ kod: kart.kod, sutun: sutun.kod });
      }}
      onDragEnd={() => {
        setHedef(false);
        surukleme.bitir();
      }}
      onDragOver={(olay) => {
        if (!birakilabilir) return;
        olay.preventDefault();
        olay.dataTransfer.dropEffect = 'move';
        setHedef(true);
      }}
      onDragLeave={() => setHedef(false)}
      onDrop={(olay) => {
        if (!birakilabilir) return;
        olay.preventDefault();
        setHedef(false);
        surukleme.birak(sutun.kod);
      }}
    >
      <div className={stiller.asamaBasligi}>
        <h3 id={kimlik} className={stiller.bolumBasligi}>
          {sutun.ad}
        </h3>
      </div>
      <div className={stiller.cumleler}>{sutun.cumleler}</div>
      {sutun.kartlar.length > 0 ? (
        <ul className={stiller.asamaListesi} aria-label={sutun.ad}>
          {sayfalama.gorunen.map((kart) =>
            kartCiz(kart, tasinir, sutun.kartlarTasinir === false ? undefined : degisim(kart.kod)),
          )}
        </ul>
      ) : null}
      <DahaFazla sayfalama={sayfalama} kapsayici={kap} />
    </section>
  );
}

/**
 * Pano görünümü. Telefonda sütunlar alt alta durur.
 * Geniş ekranda sütunlar yan yana durur ve pano kendi içinde yatay kayar.
 * Kaydırılan alan klavyeyle odaklanır. Böylece ok tuşlarıyla da kayar.
 *
 * Fareyle çalışan kullanıcı kartı başka sütuna sürükleyip bırakır. Taşımayı sunucu yapar.
 * Sürükleme tek yol değildir: karttaki düğme aynı işi klavyeyle ve dokunarak yapar.
 * Masaüstünde sütunlar yana taşarsa panonun üstünde kaç sütun kaldığı yazar.
 *
 * Pano önce ilk sütunlarını, her sütun da ilk kartlarını çizer. Gerisi düğmeyle açılır.
 */
export function Pano<K extends { kod: string }>({
  etiket,
  sutunlar,
  tur,
  kartCiz,
  tasima,
}: PanoOzellikleri<K>) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  const anahtar = useAdresAnahtari();
  const sutunSayfasi = useSayfalama({
    satirlar: sutunlar,
    kodu: (sutun) => sutun.kod,
    boyut: SAYFA_BOYUTU.panoSutunu,
    tur: 'sutun',
    anahtar,
  });
  // Pano yalnız masaüstünde yatay kayar. Telefonda kaymaz, bu yüzden sekme durağı olmaz.
  const kayar = useYerlesim() === 'masaustu';
  const inceIsaretci = useInceIsaretci();
  const [suruklenen, setSuruklenen] = useState<Surukleme['suruklenen']>(null);
  const suruklenebilir = tasima !== undefined && kayar && inceIsaretci;
  const pencere = useKartCekmecesi();
  // Pencerede yalnız o açılışta yapılan taşımanın sonucu yazar.
  const [pencerede, setPencerede] = useState(false);
  const { secili } = pencere;
  const seciliSutun = secili
    ? (sutunlar.find((s) => s.kartlar.some((kart) => kart.kod === secili.kod))?.kod ?? null)
    : null;
  function degisim(kartKodu: string): KartDegisimi | undefined {
    if (!tasima) return undefined;
    const etiket = tasima.dugme ?? t('crm:kart.tasiyin');
    const kendi = tasima.ac;
    if (kendi) return { etiket, ac: (ad) => kendi(kartKodu, ad) };
    return {
      etiket,
      ac: (ad) => {
        setPencerede(false);
        pencere.ac(kartKodu, ad);
      },
    };
  }
  const surukleme: Surukleme = {
    acik: suruklenebilir && !tasima.bekliyor,
    suruklenen,
    basla: setSuruklenen,
    bitir: () => setSuruklenen(null),
    birak: (sutun) => {
      if (suruklenen && tasima) tasima.tasi(suruklenen.kod, suruklenen.sutun, sutun);
      setSuruklenen(null);
    },
  };
  return (
    <>
      {suruklenebilir ? <p className={stiller.ikincilCumle}>{tasima.ipucu}</p> : null}
      {kayar ? <PanoKaydirma kap={kap} sutunSayisi={sutunSayfasi.gorunen.length} /> : null}
      <div
        ref={kap}
        className={stiller.pano}
        data-yon={kayar ? 'yan' : undefined}
        role="region"
        aria-label={etiket}
        tabIndex={kayar ? 0 : undefined}
      >
        {sutunSayfasi.gorunen.map((sutun) => (
          <Sutun
            key={sutun.kod}
            sutun={sutun}
            surukleme={surukleme}
            kartCiz={kartCiz}
            tur={tur}
            anahtar={anahtar}
            degisim={degisim}
          />
        ))}
      </div>
      <DahaFazla sayfalama={sutunSayfasi} kapsayici={kap} />
      {tasima ? <IslemDurumu sonuc={tasima.sonuc} hata={tasima.hata} /> : null}
      {tasima && secili ? (
        <KartCekmecesi
          acik={pencere.acik}
          kapat={pencere.kapat}
          kod={secili.kod}
          baslik={t('crm:kart.tasimaBasligi', { ad: secili.ad })}
        >
          <KartSecenekleri
            etiket={etiket}
            secenekler={sutunlar}
            simdiki={seciliSutun}
            sec={(hedef) => {
              setPencerede(true);
              if (seciliSutun) tasima.tasi(secili.kod, seciliSutun, hedef);
            }}
            bekliyor={tasima.bekliyor}
            sonuc={pencerede ? tasima.sonuc : null}
            hata={pencerede ? tasima.hata : null}
          />
        </KartCekmecesi>
      ) : null}
    </>
  );
}
