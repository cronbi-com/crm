import {
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  HourglassOutlined,
  InfoCircleOutlined,
  PlusCircleOutlined,
  RightOutlined,
} from '@ant-design/icons';
import type { ComponentType, ReactNode } from 'react';
import { aiDugmesiBaglami, aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { SayfaLinki } from './SayfaLinki';
import type { SatirModeli, SatirVurgusu } from './satir';
import stiller from './ortak.module.css';

type Ikon = ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>;

/** Durumun simgesi. Durum yalnız renkle anlatılmaz: simge ve cümle birlikte durur. */
const VURGU_IKONU: Record<SatirVurgusu, Ikon> = {
  gecikti: ExclamationCircleOutlined,
  bugun: ClockCircleOutlined,
  bekliyor: HourglassOutlined,
  yeni: PlusCircleOutlined,
  bilgi: InfoCircleOutlined,
};

function SatirIcerigi({ satir }: { satir: SatirModeli }) {
  const Ikon = VURGU_IKONU[satir.vurgu];
  return (
    <>
      {satir.saat ? <span className={stiller.saat}>{satir.saat}</span> : null}
      <span className={stiller.govde}>
        <span className={stiller.baslik}>{satir.baslik}</span>
        <span className={stiller.kayit}>
          <span className={stiller.tur}>{satir.turAdi}</span>
          {satir.kayit ? <span className={stiller.kayitAdi}>{satir.kayit}</span> : null}
        </span>
      </span>
      <span className={stiller.durum} data-vurgu={satir.vurgu}>
        <Ikon aria-hidden="true" className={stiller.durumIkonu} />
        <span className={stiller.durumMetni}>
          <span>{satir.durum}</span>
          {satir.sorumlu ? <span className={stiller.sorumlu}>{satir.sorumlu}</span> : null}
        </span>
      </span>
    </>
  );
}

export interface IsSatirlariOzellikleri {
  /** Listenin erişilebilir adı. */
  baslik: string;
  satirlar: SatirModeli[];
  /** Satırların saat sütunu var mı? */
  saatli?: boolean;
  /** Satırın başındaki kutu. Örneğin görevi bitirme kutusu. Boş dönerse yeri korunur, satırlar hizalı kalır. */
  kutu?: (satir: SatirModeli, sira: number) => ReactNode;
  /** Satırın altındaki işlemler. Bağlantının dışındadır. Geniş alanda satırın sağında durur. */
  islemler?: (satir: SatirModeli, sira: number) => ReactNode;
}

/**
 * İş satırları. "Bugün" ve Dashboard sayfaları aynı satırı kullanır.
 * Satırlar tek beyaz yüzeyde durur ve ince çizgiyle ayrılır. Her satırın tek bağlantısı vardır.
 * Satır işin ne olduğunu, hangi kayda ait olduğunu ve durumunu söyler.
 * Dar alanda durum kaydın altına iner. Geniş alanda durum satırın sağında kendi sütununda durur.
 * Sunucu satır için açıklanabilir kayıt verdiyse satırın sonunda ana yapay zekâ düğmesi durur.
 * Düğme bağlantının dışındadır. Böylece düğmeye basmak satırın sayfasını açmaz.
 */
export function IsSatirlari({
  baslik,
  satirlar,
  saatli = false,
  kutu,
  islemler,
}: IsSatirlariOzellikleri) {
  const kutular = satirlar.map((satir, sira) => kutu?.(satir, sira) ?? null);
  const kutulu = kutular.some((x) => x !== null);
  return (
    <ul
      className={stiller.liste}
      role="list"
      aria-label={baslik}
      data-saatli={saatli ? 'evet' : 'hayir'}
      data-kutulu={kutulu || undefined}
    >
      {satirlar.map((satir, sira) => {
        const islem = islemler?.(satir, sira) ?? null;
        const dugme = aiDugmesiBaglami(satir.ai, UCLU_EYLEMLER);
        return (
          <li
            key={satir.anahtar}
            className={stiller.satir}
            data-tur={satir.tur}
            data-vurgu={satir.vurgu}
            data-ai-dugmeli={dugme ? '' : undefined}
            data-islemli={islem ? '' : undefined}
            {...aiOznitelikleri('satir-listesi-satiri', satir.ai, UCLU_EYLEMLER, !dugme)}
          >
            {kutulu ? <div className={stiller.kutu}>{kutular[sira]}</div> : null}
            {satir.baglanti ? (
              <SayfaLinki baglanti={satir.baglanti} className={stiller.satirBaglantisi}>
                <SatirIcerigi satir={satir} />
                <span className={stiller.gorunmez}>{satir.baglanti.metin}</span>
                <RightOutlined aria-hidden="true" className={stiller.ok} />
              </SayfaLinki>
            ) : (
              <div className={stiller.satirGovdesi}>
                <SatirIcerigi satir={satir} />
              </div>
            )}
            {dugme ? (
              <div className={stiller.satirSonu}>
                <AiDugmesi ai={dugme} yer="satir" />
              </div>
            ) : null}
            {islem ? <div className={stiller.islemler}>{islem}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}
