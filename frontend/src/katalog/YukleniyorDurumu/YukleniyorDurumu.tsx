import { Skeleton } from 'antd';
import { useTranslation } from 'react-i18next';
import stiller from './YukleniyorDurumu.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

/**
 * İskeletin biçimi, yerine gelecek içeriğin biçimidir:
 * - "paragraf": başlık ve kısa metin. Bölüm ve panel için.
 * - "liste": kart ızgarası. Liste sayfasının gövdesi için.
 * - "satirlar": alt alta satırlar. Ayar listesi için.
 * - "kayit": solda iş, sağda bilgi sütunu. Kayıt sayfasının gövdesi için.
 * - "sayfa": sayfa başlığı, araç satırı ve kart ızgarası. Sayfanın kodu inerken.
 */
export type YukleniyorBicimi = 'paragraf' | 'liste' | 'satirlar' | 'kayit' | 'sayfa';

export interface YukleniyorDurumuOzellikleri {
  /** Görünür metin. Varsayılan: "Yükleniyor". */
  metin?: string;
  /** İskeletin biçimi. Varsayılan "paragraf". */
  bicim?: YukleniyorBicimi;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Satır genişlikleri bir başlık ve kısa bir paragrafa benzer. */
const PARAGRAF_GENISLIKLERI = ['100%', '92%', '64%'];
/** İlk ekranı dolduran kart sayısı. Gerçek listede de ilk ekranda bu kadar kart görünür. */
const KARTLAR = [0, 1, 2, 3, 4, 5];

/** Tek parça iskelet kutusu. Boyu ve genişliği sınıftan gelir. */
function Kutu({ sinif }: { sinif: string }) {
  return (
    <Skeleton.Node active className={`${stiller.kutu} ${sinif}`}>
      {null}
    </Skeleton.Node>
  );
}

function Paragraf() {
  return (
    <Skeleton
      active
      title={{ width: '40%' }}
      paragraph={{ rows: PARAGRAF_GENISLIKLERI.length, width: PARAGRAF_GENISLIKLERI }}
    />
  );
}

/** Kart iskeleti gerçek kartın yüzeyini, dolgusunu ve satırlarını taşır. */
function Kartlar() {
  return (
    <div className={stiller.kartlar}>
      {KARTLAR.map((sira) => (
        <div key={sira} className={stiller.kart}>
          <Kutu sinif={stiller.kartAdi} />
          <Kutu sinif={stiller.satir} />
          <Kutu sinif={stiller.etiket} />
        </div>
      ))}
    </div>
  );
}

function Govde({ bicim }: { bicim: YukleniyorBicimi }) {
  switch (bicim) {
    case 'paragraf':
      return <Paragraf />;
    case 'liste':
      return <Kartlar />;
    case 'satirlar':
      return (
        <div>
          {KARTLAR.map((sira) => (
            <div key={sira} className={stiller.ayarSatiri}>
              <Kutu sinif={stiller.kartAdi} />
              <Kutu sinif={stiller.etiket} />
            </div>
          ))}
        </div>
      );
    case 'kayit':
      return (
        <div className={stiller.kayit}>
          <div className={stiller.sutun}>
            <Kutu sinif={stiller.ozet} />
            <Paragraf />
          </div>
          <div className={stiller.sutun}>
            <Paragraf />
          </div>
        </div>
      );
    case 'sayfa':
      return (
        <div className={stiller.sayfa}>
          <Kutu sinif={stiller.baslik} />
          <Kutu sinif={stiller.soru} />
          <Kutu sinif={stiller.arac} />
          <Kartlar />
        </div>
      );
  }
}

/**
 * Veri gelirken görünür. antd Skeleton içeriğin yerini tutar.
 * İskeletin üstünde her zaman görünür bir yazı vardır.
 * İskelet yerine gelecek içerikle aynı ızgarayı kullanır. Böylece içerik gelince ekran kaymaz.
 * Parça kısa bir bekleyişten sonra görünür (`gecikmeli-belir` kalıbı).
 * Cevap bu süreden önce gelirse iskelet hiç görünmez ve ekran parlamaz.
 * Ekran okuyucu durumu hemen duyar. Bekleyen yalnız görüntüdür.
 * Hareket azaltma tercihinde iskelet parıltısı durur.
 */
export function YukleniyorDurumu({ metin, bicim = 'paragraf', ai }: YukleniyorDurumuOzellikleri) {
  const { t } = useTranslation();
  return (
    <div
      className={stiller.kok}
      role="status"
      aria-busy="true"
      data-gecis="gecikmeli-belir"
      data-bicim={bicim}
      {...aiOznitelikleri('yukleniyor-durumu', ai, tanim.ai.eylemler)}
    >
      <span className={stiller.metin}>{metin ?? t('katalog:yukleniyor.metin')}</span>
      <div className={stiller.iskelet} aria-hidden="true">
        <Govde bicim={bicim} />
      </div>
    </div>
  );
}
