import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  MinusOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { useId, useMemo, type ComponentType, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { Grafik } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { BolumHatasi, BolumYukleniyor } from '../ortak/BolumDurumu';
import { IsSatirlari } from '../ortak/IsSatirlari';
import { SayfaBasi } from '../ortak/SayfaBasi';
import { SayfaLinki } from '../ortak/SayfaLinki';
import { useGecikme } from '../ortak/useGecikme';
import type { DegisimModeli, DegisimYonu, GostergeModeli } from './gosterge';
import type { GrafikModeli, TabloSatiri } from './grafik';
import type { Donem, GrafikKimligi } from './model';
import { useDashboard } from './useDashboard';
import { useGostergeler } from './useGostergeler';
import { useGrafik } from './useGrafik';
import { useHakedis } from './useHakedis';
import stiller from './dashboard.module.css';

type Ikon = ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>;

/** Grafik tablosunun sütun genişlikleri, rem. */
const ILK_SUTUN_GENISLIGI = 6;
const SAYI_SUTUNU_GENISLIGI = 6;
/** Grafiğin yüksekliği, CSS piksel. Az çubuklu grafik kısa çizilir. */
const GRAFIK_YUKSEKLIGI = 240;

/** Yönün simgesi. Karşılaştırma yoksa simge çizilmez. */
const YON_IKONU: Record<DegisimYonu, Ikon | null> = {
  artti: ArrowUpOutlined,
  azaldi: ArrowDownOutlined,
  ayni: MinusOutlined,
  yok: null,
};

/** Başlıklı bölüm. Başlık bölümün erişilebilir adıdır. */
function Bolum({
  baslik,
  ek,
  kimlik,
  ai,
  children,
}: {
  baslik: string;
  /** Başlığın yanındaki kısa ek. Örneğin ayın adı. */
  ek?: string;
  kimlik: string;
  /** Bölümün yapay zekâ bağlamı. Kayıt varsa başlığın sağında ana yapay zekâ düğmesi durur. */
  ai?: AiBaglami;
  children: ReactNode;
}) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum={kimlik}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
          {baslik}
          {ek ? <span className={stiller.bolumEki}>{ek}</span> : null}
        </h2>
      </AiBaslikSatiri>
      {children}
    </section>
  );
}

function Degisim({ degisim }: { degisim: DegisimModeli }) {
  const Yon = YON_IKONU[degisim.yon];
  return (
    <span className={stiller.degisim} data-ton={degisim.ton} data-yon={degisim.yon}>
      {Yon ? <Yon aria-hidden="true" className={stiller.degisimIkonu} /> : null}
      <span>{degisim.metin}</span>
    </span>
  );
}

function GostergeIcerigi({ gosterge }: { gosterge: GostergeModeli }) {
  return (
    <>
      <span className={stiller.gostergeBasligi}>{gosterge.baslik}</span>
      <span className={stiller.deger}>{gosterge.deger}</span>
      {gosterge.degisim ? <Degisim degisim={gosterge.degisim} /> : null}
      <span className={stiller.gostergeCumlesi}>{gosterge.cumle}</span>
      {gosterge.degisim ? <span className={stiller.onceki}>{gosterge.degisim.cumle}</span> : null}
    </>
  );
}

/**
 * Rakam şeridi. Rakamlar tek beyaz yüzeyde durur ve ince çizgiyle ayrılır.
 * Her rakamın yanında cümlesi vardır. Rakam özetlediği sayfaya bağlanır.
 */
function Gostergeler({ baslik, gostergeler }: { baslik: string; gostergeler: GostergeModeli[] }) {
  return (
    <ul className={stiller.gostergeler} role="list" aria-label={baslik}>
      {gostergeler.map((gosterge) => (
        <li key={gosterge.anahtar} className={stiller.gosterge} data-gosterge={gosterge.anahtar}>
          {gosterge.baglanti ? (
            <SayfaLinki baglanti={gosterge.baglanti} className={stiller.hucre}>
              <GostergeIcerigi gosterge={gosterge} />
              <span className={stiller.hucreBaglantisi}>
                {gosterge.baglanti.metin}
                <RightOutlined aria-hidden="true" />
              </span>
            </SayfaLinki>
          ) : (
            <div className={stiller.hucre}>
              <GostergeIcerigi gosterge={gosterge} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function GostergelerBolumu({ donem }: { donem: Donem }) {
  const { t } = useTranslation();
  const model = useGostergeler(donem);
  const baslik = t('bugun:dashboard.gostergeler.baslik');
  return (
    <Bolum baslik={baslik} kimlik="gostergeler">
      {model.durum === 'yukleniyor' ? (
        <BolumYukleniyor metin={t('bugun:dashboard.gostergeler.yukleniyor')} />
      ) : null}
      {model.durum === 'hata' ? (
        <BolumHatasi
          baslik={t('bugun:dashboard.gostergeler.hataBaslik')}
          aciklama={t('bugun:dashboard.bolumHataAciklama')}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      {model.durum === 'hazir' && model.gostergeler.length === 0 ? (
        <p className={stiller.cumle}>{t('bugun:dashboard.gostergeler.bos')}</p>
      ) : null}
      {model.durum === 'hazir' && model.gostergeler.length > 0 ? (
        <Gostergeler baslik={baslik} gostergeler={model.gostergeler} />
      ) : null}
    </Bolum>
  );
}

/**
 * Grafiğin aynı veriyi gösteren tablosu. Kart genişse tablo, darsa değer listesi görünür.
 * Değer listesinde her satır adını ve değerlerini etiketleriyle taşır. Hiçbir sütun gizlenmez.
 * Hangisinin görüneceğini kartın genişliği belirler (kapsayıcı sorgusu).
 */
function GrafikTablosu({ grafik }: { grafik: GrafikModeli }) {
  const model = useMemo<VeriModeli<TabloSatiri>>(
    () => ({
      sutunlar: grafik.tablo.sutunlar.map((baslik, sira) => ({
        anahtar: String(sira),
        baslik,
        deger: (satir: TabloSatiri) => satir.hucreler[sira] ?? '',
        tur: sira === 0 ? ('metin' as const) : ('tutar' as const),
        // Grafik kartı dardır. Sütunlar okunur en az genişliği korur, başlık kelime arasından sarılır.
        enAzGenislik: sira === 0 ? ILK_SUTUN_GENISLIGI : SAYI_SUTUNU_GENISLIGI,
        birincil: sira === 0,
      })),
      satirlar: grafik.tablo.satirlar,
      satirAnahtari: (satir) => satir.anahtar,
    }),
    [grafik.tablo],
  );
  if (grafik.tablo.satirlar.length === 0) return null;
  const [, ...degerSutunlari] = grafik.tablo.sutunlar;
  return (
    <>
      <div className={stiller.tabloGenis} data-tablo="genis">
        <VeriTablosu model={model} baslik={grafik.baslik} yuzey="yok" aiDugmesi={false} />
      </div>
      <ul className={stiller.tabloDar} role="list" aria-label={grafik.baslik} data-tablo="dar">
        {grafik.tablo.satirlar.map((satir) => (
          <li key={satir.anahtar} className={stiller.degerSatiri}>
            <span className={stiller.degerAdi}>{satir.hucreler[0]}</span>
            <dl className={stiller.degerCiftleri}>
              {degerSutunlari.map((baslik, sira) => (
                <div key={baslik} className={stiller.degerCifti}>
                  <dt>{baslik}</dt>
                  <dd>{satir.hucreler[sira + 1] ?? ''}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Tek grafik kartı: başlık, özet cümlesi, grafik ve aynı verinin tablosu.
 * Çizilecek veri yoksa grafik çizilmez. Yerine sunucunun boş cümlesi yazılır.
 */
function GrafikKarti({ grafik }: { grafik: GrafikModeli }) {
  const baslikKimligi = useId();
  return (
    <article className={stiller.kart} aria-labelledby={baslikKimligi} data-grafik={grafik.kimlik}>
      <h3 id={baslikKimligi} className={stiller.kartBasligi}>
        {grafik.baslik}
      </h3>
      {grafik.secenek ? (
        <Grafik
          ozet={grafik.ozet}
          secenek={grafik.secenek}
          yukseklik={grafik.yukseklik ?? GRAFIK_YUKSEKLIGI}
          yuzey="yok"
          aiDugmesi={false}
        >
          <GrafikTablosu grafik={grafik} />
        </Grafik>
      ) : (
        <>
          <p className={stiller.cumle} data-alan="bos">
            {grafik.bosCumle ?? grafik.ozet}
          </p>
          <GrafikTablosu grafik={grafik} />
        </>
      )}
      {grafik.baglanti ? (
        <SayfaLinki baglanti={grafik.baglanti} className={stiller.baglanti}>
          {grafik.baglanti.metin}
        </SayfaLinki>
      ) : null}
    </article>
  );
}

/** Her grafik kendi sorgusunu yapar. Bir grafik hata verirse ötekiler çalışır. */
function GrafikYuvasi({
  kimlik,
  baslik,
  donem,
}: {
  kimlik: GrafikKimligi;
  baslik: string;
  donem: Donem;
}) {
  const { t } = useTranslation();
  const model = useGrafik(kimlik, donem);
  if (model.durum === 'hazir') return <GrafikKarti grafik={model} />;
  return (
    <article className={stiller.kart} aria-label={baslik} data-grafik={kimlik}>
      <h3 className={stiller.kartBasligi}>{baslik}</h3>
      {model.durum === 'yukleniyor' ? (
        <BolumYukleniyor metin={t('bugun:dashboard.grafikler.yukleniyor')} />
      ) : (
        <HataDurumu
          baslik={t('bugun:dashboard.grafikler.hataBaslik')}
          aciklama={t('bugun:dashboard.bolumHataAciklama')}
          tekrarDene={model.tekrarDene}
        />
      )}
    </article>
  );
}

function HakedisBolumu({ donem }: { donem: Donem }) {
  const { t } = useTranslation();
  const model = useHakedis(donem);
  if (model.durum === 'yukleniyor') {
    return <BolumYukleniyor metin={t('bugun:dashboard.hakedis.yukleniyor')} />;
  }
  if (model.durum === 'hata') {
    return (
      <BolumHatasi
        baslik={t('bugun:dashboard.hakedis.hataBaslik')}
        aciklama={t('bugun:dashboard.bolumHataAciklama')}
        tekrarDene={model.tekrarDene}
      />
    );
  }
  const { kapanis, kararlar, dagilim } = model;
  const yan = kapanis !== null || kararlar !== null;
  return (
    <Bolum baslik={model.baslik} ek={model.ayAdi} kimlik="hakedis" ai={model.ai}>
      <p className={stiller.cumle}>{model.cumle}</p>
      <Gostergeler baslik={t('bugun:dashboard.hakedis.rakamlar')} gostergeler={model.rakamlar} />
      {dagilim || yan ? (
        <div className={stiller.ikili} data-tek={dagilim && yan ? 'hayir' : 'evet'}>
          {dagilim ? <GrafikKarti grafik={dagilim} /> : null}
          {yan ? (
            <div className={stiller.yan}>
              {kapanis ? (
                <article className={stiller.kart} data-alan="kapanis">
                  <h3 className={stiller.kartBasligi}>{t('bugun:dashboard.hakedis.kapanis')}</h3>
                  <div>
                    <DurumEtiketi durum={kapanis.etiket} metin={kapanis.durumAdi} />
                  </div>
                  <p className={stiller.cumle}>{kapanis.cumle}</p>
                  {kapanis.baglanti ? (
                    <SayfaLinki baglanti={kapanis.baglanti} className={stiller.baglanti}>
                      {kapanis.baglanti.metin}
                    </SayfaLinki>
                  ) : null}
                </article>
              ) : null}
              {kararlar ? (
                <div className={stiller.kararlar} data-alan="kararlar">
                  <h3 className={stiller.kartBasligi}>{t('bugun:dashboard.hakedis.kararlar')}</h3>
                  <p className={stiller.cumle}>{kararlar.cumle}</p>
                  {kararlar.satirlar.length > 0 ? (
                    <IsSatirlari
                      baslik={t('bugun:dashboard.hakedis.kararlar')}
                      satirlar={kararlar.satirlar}
                    />
                  ) : null}
                  {kararlar.fazlasi ? <p className={stiller.ikincil}>{kararlar.fazlasi}</p> : null}
                  {kararlar.tumu ? (
                    <SayfaLinki baglanti={kararlar.tumu} className={stiller.baglanti}>
                      {kararlar.tumu.metin}
                    </SayfaLinki>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Bolum>
  );
}

/**
 * Dashboard sayfası: "İş nasıl gidiyor?" sorusuna cevap verir.
 * Dönem adreste durur. Rakamlar, her grafik ve hakediş bölümü ayrı ayrı yüklenir.
 * Hangi parçanın görüneceğine sunucu karar verir. Ortak yalnız kendi rakamlarını görür.
 */
export default function DashboardSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  const model = useDashboard();
  const gecikti = useGecikme(model.durum === 'yukleniyor');
  const guncelleniyor = model.durum === 'hazir' && model.guncelleniyor;
  return (
    <div className={stiller.kok} data-sayfa="dashboard" aria-busy={guncelleniyor}>
      <SayfaBasi baslik={baslik} soru={soru}>
        {model.durum === 'hazir' ? (
          <div className={stiller.donem} data-alan="donem">
            <p className={stiller.ozet}>{model.ozet}</p>
            <div className={stiller.donemSecimi}>
              <SekmeGrubu<Donem>
                aria-label={t('bugun:dashboard.donem.etiket')}
                options={model.donemler.map((d) => ({ value: d.kod, label: d.ad }))}
                value={model.donem}
                onChange={model.donemSec}
              />
            </div>
            <div className={stiller.donemMetni}>
              <p className={stiller.ikincil}>{model.aralik}</p>
              <p className={stiller.ikincil}>{model.karsilastirma}</p>
              {/* Dönem değişince eski rakamlar yerinde kalır. Ekran bunu söyler. */}
              <p className={stiller.ikincil} role="status" data-alan="guncelleniyor">
                {guncelleniyor ? t('bugun:dashboard.donem.guncelleniyor') : null}
              </p>
            </div>
          </div>
        ) : null}
      </SayfaBasi>
      {gecikti ? <YukleniyorDurumu metin={t('bugun:dashboard.yukleniyor')} /> : null}
      {model.durum === 'hata' ? (
        <HataDurumu
          baslik={t('bugun:dashboard.hata.baslik')}
          aciklama={t('bugun:dashboard.hata.aciklama')}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      {model.durum === 'hazir' ? (
        <>
          <GostergelerBolumu donem={model.donem} />
          {model.grafikler.length > 0 ? (
            <Bolum baslik={t('bugun:dashboard.grafikler.baslik')} kimlik="grafikler">
              <div className={stiller.grafikler}>
                {model.grafikler.map((g) => (
                  <GrafikYuvasi
                    key={g.kimlik}
                    kimlik={g.kimlik}
                    baslik={g.baslik}
                    donem={model.donem}
                  />
                ))}
              </div>
            </Bolum>
          ) : null}
          {model.hakedisVar ? <HakedisBolumu donem={model.donem} /> : null}
        </>
      ) : null}
    </div>
  );
}
