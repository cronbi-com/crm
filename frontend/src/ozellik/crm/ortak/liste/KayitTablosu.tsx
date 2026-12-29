import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AlanTuru, ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { SutunTuru, VeriModeli, VeriSecimi, VeriSutunu } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi, tarih, tutar } from '@/uygulama/bicim';
import type { SatirIslemleriOzellikleri } from '../silme/SatirIslemleri';
import { SatirIslemleri } from '../silme/SatirIslemleri';
import { epostaBaglantisi, telefonBaglantisi } from '../model';
import { useIzinler } from '../useIzinler';
import { yonAdi } from './cumleler';
import { AlanlarYok } from './FiltreDurumlari';
import { siradakiSiralama } from './kosul';
import stiller from './liste.module.css';
import { SutunSuzgeci } from './SutunSuzgeci';
import type { ListeDenetimi } from './useListeDenetimi';

const OZEL = 'ozel.';
const TURLER: Record<AlanTuru, SutunTuru> = {
  metin: 'metin',
  sayi: 'tutar',
  tutar: 'tutar',
  tarih: 'tarih',
  secim: 'metin',
  'evet-hayir': 'metin',
};
/** Uzun metin taşıyan alanlar. Bu sütunlar kalan yeri alır ve satır satır sarılır. */
const UZUN_ALANLAR = new Set(['ihtiyac', 'konu', 'baslik']);
/**
 * Kendi genişliği olan alanlar, `rem` olarak. Çözüm süresi tam cümledir, dar kalırsa beş satıra bölünürdü.
 * Öncelik tek kısa sözdür. Kişi adı iki kelimedir ve kelime arasından sarılır.
 * Değerler birlikte, 1440 pikselde seçim kutusu varken de çözüm süresinin kesilmesini önler.
 */
const ALAN_GENISLIGI: Partial<Record<string, number>> = {
  sla_durumu: 14,
  oncelik: 8,
  musteri_adi: 9,
  sorumlu_adi: 9,
};

/**
 * Telefon ve e-posta sütunu tıklanınca arama ya da yeni e-posta açılır.
 * Liste kendi e-posta adresini verirse o açılır. CRM'den giden e-posta kayıtta izlenir.
 */
function iletisimBaglantisi<K extends object>(
  alan: string,
  epostaAdresi?: (kayit: K) => string | null,
) {
  const kur =
    alan === 'telefon' ? telefonBaglantisi : alan === 'eposta' ? epostaBaglantisi : undefined;
  if (!kur) return undefined;
  return ({ kayit }: { kayit: K }) => {
    if (alan === 'eposta' && epostaAdresi) return epostaAdresi(kayit);
    const deger = (kayit as Record<string, unknown>)[alan];
    return typeof deger === 'string' ? kur(deger) : null;
  };
}

export interface TabloSatiri<K> {
  kod: string;
  adres: string;
  /** Sunucudan gelen kayıt. Sütunların değeri buradan okunur. */
  kayit: K;
}

/** Alanın kendi hücresi. Örneğin durum etiketi. Verilmeyen alan türüne göre yazılır. */
export type Hucreler<K> = Partial<Record<string, (kayit: K) => ReactNode>>;

/**
 * CRM listelerinin tablosu. Sütunları kullanıcı seçer.
 * Başlığa basınca liste o sütuna göre sıralanır. Yanındaki düğme sütunu filtreler.
 * Sıralamayı ve filtreyi sunucu yapar. Böylece ekranda olmayan kayıtlar da hesaba girer.
 */
export function KayitTablosu<K extends object>({
  denetim,
  baslik,
  satirlar,
  hucreler,
  bekliyor = false,
  secim,
  ekSutun,
  epostaAdresi,
  islemler,
}: {
  denetim: ListeDenetimi;
  baslik: string;
  satirlar: readonly TabloSatiri<K>[];
  hucreler: Hucreler<K>;
  /** Yeni liste yoldaysa doğrudur. Eski satırlar ekranda kalır, odak kaybolmaz. */
  bekliyor?: boolean;
  /** Verilirse satırlar seçilir. Toplu işlem bu seçimi kullanır. */
  secim?: VeriSecimi<TabloSatiri<K>>;
  /** Kullanıcının seçmediği son sütun. Örneğin satırın düğmesi. */
  ekSutun?: VeriSutunu<TabloSatiri<K>> | undefined;
  /** Verilirse e-posta hücresi bu adresi açar. `null` dönerse adres düz yazıdır. */
  epostaAdresi?: (kayit: K) => string | null;
  /** Satırın düzenleme ve silme düğmeleri. */
  islemler?: ((satir: TabloSatiri<K>) => SatirIslemleriOzellikleri) | undefined;
}) {
  const { t } = useTranslation();
  const bos = t('crm:sutunlar.bosDeger');
  const izin = useIzinler();
  // Hiçbir satırda düğme çizilmeyecekse boş sütun da çizilmez.
  const islemVar =
    islemler !== undefined && (izin.yazabilir || izin.silebilir || izin.kendiKaydiniSilebilir);

  const yaz = (alan: ListeAlani, kayit: K): ReactNode => {
    const ozelHucre = hucreler[alan.alan];
    if (ozelHucre) return ozelHucre(kayit) ?? bos;
    if (alan.ozel) {
      const { ozel_alanlar: degerler } = kayit as {
        ozel_alanlar?: readonly { anahtar: string; deger: string }[];
      };
      return degerler?.find((o) => OZEL + o.anahtar === alan.alan)?.deger || bos;
    }
    const deger = (kayit as Record<string, unknown>)[alan.alan];
    if (deger === null || deger === undefined || deger === '') return bos;
    if (alan.tur === 'tarih') return tarih(String(deger).slice(0, 10));
    if (alan.tur === 'tutar') return tutar(Number(deger));
    if (alan.tur === 'sayi') return sayi(Number(deger));
    if (alan.tur === 'evet-hayir') return deger ? t('crm:filtre.evet') : t('crm:filtre.hayir');
    return alan.secenekler.find((s) => s.kod === deger)?.ad ?? String(deger);
  };
  const model: VeriModeli<TabloSatiri<K>> = {
    sutunlar: denetim.sutunlar.map((alan): VeriSutunu<TabloSatiri<K>> => {
      const sira = denetim.siralar.find((s) => s.alan === alan.alan);
      const [sonraki] = siradakiSiralama(denetim.siralar, alan.alan);
      return {
        anahtar: alan.alan,
        baslik: alan.ad,
        tur: UZUN_ALANLAR.has(alan.alan) ? 'aciklama' : TURLER[alan.tur],
        enAzGenislik: ALAN_GENISLIGI[alan.alan],
        birincil: alan === denetim.alanlar[0],
        deger: (satir) => yaz(alan, satir.kayit),
        baglanti: iletisimBaglantisi(alan.alan, epostaAdresi),
        siralama: {
          yon: sira ? (sira.ters ? 'azalan' : 'artan') : null,
          aciklama: sonraki
            ? t('crm:sirala.sutun.sirala', {
                ad: alan.ad,
                yon: yonAdi(t, alan.tur, sonraki.ters),
              })
            : t('crm:sirala.sutun.kaldir', { ad: alan.ad }),
          sec: () => denetim.siralaYaz(siradakiSiralama(denetim.siralar, alan.alan)),
        },
        baslikEylemi: <SutunSuzgeci denetim={denetim} alan={alan} />,
      };
    }),
    satirlar: [...satirlar],
    satirAnahtari: (s) => s.kod,
    satirBaglantisi: (s) => s.adres,
    secim,
    satirEylemleri: islemVar
      ? {
          baslik: t('crm:silme.islemler'),
          ciz: (satir) => <SatirIslemleri {...islemler(satir)} />,
        }
      : undefined,
  };

  if (ekSutun) model.sutunlar.push(ekSutun);

  if (denetim.sutunlar.length === 0) return <AlanlarYok denetim={denetim} />;
  // Eski liste boştu ve yenisi yolda. Boş tablo yerine yüklendiği yazar.
  if (bekliyor && satirlar.length === 0) {
    return <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
  }
  return (
    <div className={stiller.tablo} aria-busy={bekliyor}>
      <VeriGorunumu model={model} baslik={baslik} aiDugmesi={false} />
    </div>
  );
}
