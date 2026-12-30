import { ArrowDownIcon, ArrowsDownUpIcon, ArrowUpIcon } from '@/tasarim/simge';
import { Checkbox, ConfigProvider, Table } from 'antd';
import type { TableColumnsType, ThemeConfig } from 'antd';
import type { HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { HucreBaglantisi } from '@/katalog/VeriGorunumu/HucreBaglantisi';
import { birincilSutun, enAzGenislik } from '@/katalog/VeriGorunumu/model';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import type { SatirAi, VeriModeli, VeriSutunu } from '@/katalog/VeriGorunumu/model';
import { aiDugmesiBaglami, aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';
import { YanaKaydirma } from './YanaKaydirma';
import stiller from './VeriTablosu.module.css';

/**
 * Tablonun antd bileşen tokenları. Değerler merkezi CSS değişkenlerinden gelir.
 * Başlık satırı ayrı yüzey tonundadır. Başlık hücreleri arasında dikey çizgi yoktur.
 * Köşeleri dış bölge yuvarlar. Bu yüzden iç tablo köşe çizmez.
 */
const TABLO_TEMASI: ThemeConfig = {
  components: {
    Table: {
      headerBg: 'var(--sp-renk-yuzey-ikincil)',
      headerColor: 'var(--sp-renk-baslik)',
      headerSplitColor: 'transparent',
      headerBorderRadius: 0,
      rowHoverBg: 'var(--sp-renk-zemin)',
      borderColor: 'var(--sp-renk-ayirici)',
    },
  },
};

export interface VeriTablosuOzellikleri<T> {
  model: VeriModeli<T>;
  baslik: string;
  /**
   * "kart": tablo kendi beyaz bölgesinde durur. Varsayılan budur.
   * "yok": tablo çerçevesiz durur. Tablo zaten bir kartın içindeyse bunu seçin.
   * Kutu içinde kutu olmaz.
   */
  yuzey?: 'kart' | 'yok';
  /** Tablonun AI bağlamı. Tablo bütün olarak özetlenebilir. */
  ai?: AiBaglami;
  /** Her satırın AI bağlamı. Böylece her satır kendi kaydıdır. */
  satirAi?: SatirAi<T>;
  /**
   * Yanlışsa satırlar AI düğmesini çizmez. Varsayılan doğru.
   * Özellik satırlara kendi AI düğmesini koyduysa bunu kullanır. Böylece satırda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

const ARIA_SIRALAMA = { artan: 'ascending', azalan: 'descending' } as const;

/** Yana kayarken yerinde kalan hücre. `YanaKaydirma` sütunun genişliğini başlıktan ölçer. */
const sabitHucre = (className: string | undefined, yer: 'bas' | 'son') =>
  ({ className, 'data-sabit': yer }) as HTMLAttributes<HTMLElement>;

/** Sıralanan ya da eylemi olan başlık. Öteki başlıklar düz yazıdır. */
function SutunBasligi<T>({ sutun }: { sutun: VeriSutunu<T> }) {
  const { siralama, baslikEylemi, baslik } = sutun;
  return (
    <span className={stiller.baslikAlani} data-tur={sutun.tur}>
      {siralama ? (
        <button
          type="button"
          className={stiller.siralaDugmesi}
          data-yon={siralama.yon ?? undefined}
          title={siralama.aciklama}
          onClick={siralama.sec}
        >
          {baslik}
          <span className={stiller.yon} aria-hidden="true">
            {siralama.yon === null ? <ArrowsDownUpIcon /> : null}
            {siralama.yon === 'artan' ? <ArrowUpIcon weight="bold" /> : null}
            {siralama.yon === 'azalan' ? <ArrowDownIcon weight="bold" /> : null}
          </span>
        </button>
      ) : (
        baslik
      )}
      {baslikEylemi}
    </span>
  );
}

/**
 * Masaüstü görünümü. Tablo kendi bölgesi içinde yana kayar. Kaydığını `YanaKaydirma` gösterir.
 * Bölge beyaz yüzeydir. Köşeleri yuvarlaktır ve yumuşak gölgesi vardır.
 * Sayfa hiçbir zaman yana taşmaz.
 * Satırın kaydı varsa AI düğmesi satırın son hücresinde durur. Düğme yalnız simgedir.
 * Tablonun bütün bağlamı (`ai`) düğme çizmez. Bütün tablo için düğme, tabloyu taşıyan bölümdedir.
 */
export function VeriTablosu<T extends object>({
  model,
  baslik,
  yuzey = 'kart',
  ai,
  satirAi,
  aiDugmesi = true,
}: VeriTablosuOzellikleri<T>) {
  const { t } = useTranslation();
  const birincil = birincilSutun(model.sutunlar);
  // Her satırın AI bağlamı bir kez hesaplanır. Satır öznitelikleri ve düğme aynı bağlamı kullanır.
  const satirBaglamlari = new Map(model.satirlar.map((satir) => [satir, satirAi?.(satir)]));
  const satirDugmesi = (satir: T) =>
    aiDugmesiBaglami(satirBaglamlari.get(satir), SATIR_AI_EYLEMLERI, aiDugmesi);
  const dugmeSutunuVar = model.satirlar.some((satir) => satirDugmesi(satir) !== null);

  const sutunlar: TableColumnsType<T> = model.sutunlar.map((sutun) => {
    const genislik = enAzGenislik(sutun);
    const tur = sutun.tur ?? 'metin';
    return {
      key: sutun.anahtar,
      title: sutun.siralama || sutun.baslikEylemi ? <SutunBasligi sutun={sutun} /> : sutun.baslik,
      align: tur === 'tutar' ? 'right' : 'left',
      onHeaderCell: () => ({
        style: { minWidth: genislik },
        className: stiller.baslikHucresi,
        'aria-sort': sutun.siralama?.yon ? ARIA_SIRALAMA[sutun.siralama.yon] : undefined,
        'data-eylemli': sutun.siralama || sutun.baslikEylemi ? '' : undefined,
      }),
      onCell: () => ({ style: { minWidth: genislik }, 'data-tur': tur }) as object,
      render: (_: unknown, satir: T) => {
        const icerik = sutun.deger(satir);
        if (sutun !== birincil) {
          const hedef = sutun.baglanti?.(satir);
          return hedef ? (
            <HucreBaglantisi adres={hedef} className={stiller.baglanti}>
              {icerik}
            </HucreBaglantisi>
          ) : (
            icerik
          );
        }
        const adres = model.satirBaglantisi?.(satir);
        return adres ? (
          <a href={adres} className={stiller.baglanti}>
            {icerik}
          </a>
        ) : (
          icerik
        );
      },
    };
  });

  const { secim } = model;
  if (secim) {
    sutunlar.unshift({
      key: 'secim',
      title: (
        <Checkbox
          className={stiller.kutu}
          aria-label={secim.hepsi.etiket}
          checked={secim.hepsi.durum === 'hepsi'}
          indeterminate={secim.hepsi.durum === 'bazi'}
          onChange={(olay) => secim.hepsi.degistir(olay.target.checked)}
        />
      ),
      onHeaderCell: () => sabitHucre(stiller.kutuHucresi, 'bas'),
      onCell: () => sabitHucre(stiller.kutuHucresi, 'bas'),
      render: (_: unknown, satir: T) => (
        <Checkbox
          className={stiller.kutu}
          data-coklu-secim=""
          aria-label={secim.etiket(satir)}
          checked={secim.seciliMi(satir)}
          onChange={(olay) => secim.degistir(satir, olay.target.checked)}
        />
      ),
    });
  }

  const { satirEylemleri } = model;
  if (satirEylemleri) {
    sutunlar.push({
      key: 'satir-eylemleri',
      title: <span className={stiller.gizli}>{satirEylemleri.baslik}</span>,
      onHeaderCell: () => sabitHucre(stiller.dugmeHucresi, 'son'),
      onCell: () => sabitHucre(stiller.dugmeHucresi, 'son'),
      render: (_: unknown, satir: T) => satirEylemleri.ciz(satir),
    });
  }

  // AI düğmesi son sütundadır. Sütun başlığı yalnız ekran okuyucu içindir.
  if (dugmeSutunuVar) {
    sutunlar.push({
      key: 'ai-dugmesi',
      title: <span className={stiller.gizli}>{t('katalog:aiDugmesi.sutunBasligi')}</span>,
      onHeaderCell: () => sabitHucre(stiller.dugmeHucresi, 'son'),
      onCell: () => sabitHucre(stiller.dugmeHucresi, 'son'),
      render: (_: unknown, satir: T) => {
        const dugme = satirDugmesi(satir);
        return dugme ? <AiDugmesi ai={dugme} yer="satir" /> : null;
      },
    });
  }

  return (
    <YanaKaydirma
      baslik={baslik}
      yuzey={yuzey}
      bolge={{
        role: 'region',
        'aria-label': t('liste:veri.tabloBolgesi', { baslik }),
        tabIndex: 0,
        ...aiOznitelikleri('veri-tablosu', ai, tanim.ai.eylemler),
      }}
    >
      <ConfigProvider theme={TABLO_TEMASI}>
        <Table<T>
          className={stiller.tablo}
          columns={sutunlar}
          dataSource={model.satirlar}
          rowKey={(satir) => model.satirAnahtari(satir)}
          pagination={false}
          tableLayout="auto"
          onRow={(satir) =>
            // Düğme varsa klavye düğmeye gelir. Satırın kendisi ayrıca odak almaz.
            aiOznitelikleri(
              'veri-tablosu-satiri',
              satirBaglamlari.get(satir),
              SATIR_AI_EYLEMLERI,
              satirDugmesi(satir) === null,
            ) as HTMLAttributes<HTMLTableRowElement>
          }
        />
      </ConfigProvider>
    </YanaKaydirma>
  );
}
