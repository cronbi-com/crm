import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { sayi, tarih } from '@/uygulama/bicim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import stiller from '../ortak/crm.module.css';
import { GorevListesi, kayitAdresi } from '../ortak/GorevListesi';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { KayitTablosu, type Hucreler } from '../ortak/liste/KayitTablosu';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { isZamaniCumlesi, zamanAdi, ZAMAN_ETIKETI } from '../ortak/model';
import { KartEylemleri, type KartDegisimi } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import { secilenGorev, type TopluSecim } from '../ortak/toplu/useTopluSecim';
import type { GorevIslemi } from '../ortak/useGorevIslemi';
import { useGorevlerSorgusu, type Gorev, type ListeSuzgeciSorgusu } from '../sorgular';
import type { GorevGorunumu } from './gorunumler';
import type { GorevlerModeli } from './useGorevler';
import { useGorevFormu, type GorevFormIstegi } from '../ortak/useGorevFormu';
import { useGorevTasima } from './useGorevTasima';

/** Görevin gününü anlatan cümle. Tamamlanan görevde "Tamamlandı" yazar. */
function useGunCumlesi() {
  const { t } = useTranslation();
  return (gorev: Gorev) =>
    gorev.durum === 'tamamlandi'
      ? t('crm:gorevler.tamamlandiEtiketi')
      : isZamaniCumlesi(t, gorev.zaman, gorev.bitis_tarihi);
}

function DurumRozeti({ gorev }: { gorev: Gorev }) {
  const { t } = useTranslation();
  return gorev.durum === 'tamamlandi' ? (
    <DurumEtiketi durum="kapandi" metin={t('crm:gorevler.tamamlandiEtiketi')} />
  ) : (
    <DurumEtiketi durum={ZAMAN_ETIKETI[gorev.zaman]} metin={zamanAdi(t, gorev.zaman)} />
  );
}

const HUCRELER: Hucreler<Gorev> = {
  zaman: (gorev) => <DurumRozeti gorev={gorev} />,
};

const gorevKaydi = ({ kod, baslik, surum }: Gorev) => ({
  tur: 'gorevler' as const,
  kod,
  ad: baslik,
  surum,
});

/** Bir görevin kartı. Başlık görevin bağlı olduğu kaydı açar. */
function GorevKarti({
  gorev,
  seviye,
  suruklenir,
  degistir,
  duzenle,
}: {
  gorev: Gorev;
  seviye?: 3 | 4;
  suruklenir?: boolean;
  degistir?: KartDegisimi;
  /** Görevin kendi sayfası yoktur. Düzenleme formu listenin üstünde açılır. */
  duzenle: (gorev: Gorev) => void;
}) {
  const gunCumlesi = useGunCumlesi();
  return (
    <KayitKarti
      kod={gorev.kod}
      adres={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
      baslik={gorev.baslik}
      seviye={seviye}
      suruklenir={suruklenir}
      eylemler={
        <KartEylemleri
          ad={gorev.baslik}
          telefon={gorev.arama_telefonu}
          degistir={degistir}
          yonetim={{ kayit: gorevKaydi(gorev), duzenle: () => duzenle(gorev) }}
        />
      }
    >
      <p className={stiller.ikincilCumle}>{gorev.kayit_adi}</p>
      <p className={stiller.cumle}>{gunCumlesi(gorev)}</p>
    </KayitKarti>
  );
}

/**
 * Görev panosu. Sütunları ve sayıları sunucu verir: gecikmiş, bugün, sonra ve tamamlandı.
 * Pano açık ve tamamlanan görevlerin hepsini gösterir. Bu yüzden görevleri kendisi ister.
 */
function PanoGorunumu({ islem, suzgec }: { islem: GorevIslemi; suzgec: ListeSuzgeciSorgusu }) {
  const { t } = useTranslation();
  const sorgu = useGorevlerSorgusu(null, true, suzgec);
  const tasima = useGorevTasima();
  const form = useGorevFormu(islem, sorgu.data?.gorevler ?? []);
  return (
    <>
      <SorguDurumu sorgu={sorgu}>
        {(veri) => (
          <GrupPanosu
            liste="gorev"
            etiket={t('crm:gorevler.pano.etiket')}
            kartlar={veri.gorevler}
            kosul={suzgec.kosul}
            ara={suzgec.ara}
            sirali={Boolean(suzgec.sirala)}
            sayiCumlesi={(adet) => t('crm:gorevler.pano.sayi', { sayi: sayi(adet) })}
            kartCiz={(gorev, suruklenir, degistir) => (
              <GorevKarti
                key={gorev.kod}
                gorev={gorev}
                seviye={4}
                suruklenir={suruklenir}
                degistir={degistir}
                duzenle={(gorev) => form.ac({ tur: 'duzenle', gorev })}
              />
            )}
            // Yazamayan kullanıcı kartı sürükleyemez. Pano yalnız okunur.
            tasima={
              islem.yazabilir
                ? {
                    tasi: (kartKodu, kaynak, hedef) => {
                      const gorev = veri.gorevler.find((g) => g.kod === kartKodu);
                      if (gorev) tasima.tasi(gorev, kaynak, hedef);
                    },
                    bekliyor: tasima.bekliyor,
                    sonuc: tasima.sonuc,
                    hata: tasima.hata,
                    ipucu: t('crm:gorevler.pano.surukle'),
                  }
                : undefined
            }
          />
        )}
      </SorguDurumu>
      {form.pencere}
    </>
  );
}

/** Seçili görevin ayrıntısı. Görev buradan tamamlanır ve kaydı buradan açılır. */
function Ayrinti({
  gorev,
  islem,
  formAc,
}: {
  gorev: Gorev | undefined;
  islem: GorevIslemi;
  formAc: (istek: GorevFormIstegi) => void;
}) {
  const { t } = useTranslation();
  if (!gorev) return <p className={stiller.ikincilCumle}>{t('crm:gorevler.bolunmus.secin')}</p>;
  return (
    <div className={stiller.kayit}>
      <h3 className={stiller.kayitAdi}>{gorev.baslik}</h3>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {t('crm:gorevler.bolunmus.gun', { tarih: tarih(gorev.bitis_tarihi) })}
        </p>
        <p className={stiller.cumle}>
          {t('crm:gorevler.bolunmus.sorumlu', { ad: gorev.sorumlu_adi })}
        </p>
        <p className={stiller.cumle}>{t('crm:gorevler.bolunmus.kayit', { ad: gorev.kayit_adi })}</p>
      </div>
      <GorevListesi
        gorevler={[gorev]}
        islem={islem}
        etiket={t('crm:gorevler.bolunmus.ayrinti')}
        kayitBaglantisi
        formAc={formAc}
      />
    </div>
  );
}

/**
 * Görev listesinin öteki görünümleri: tablo, pano, "Liste ve ayrıntı", takvim, zaman çizelgesi,
 * özet tablo ve huni. Bu dosya ayrı parçadır (chunk). Yalnız "Liste" dışında bir görünüm seçilince
 * iner. Grupları, sayıları, oranları, takvim günlerini ve çizelge hücrelerini sunucu hesaplar.
 */
export default function GorevGorunumleri({
  gorunum,
  gorevler,
  model,
  secim,
  formAc,
}: {
  gorunum: Exclude<GorevGorunumu, 'liste'>;
  /** Sayfadaki seçime göre gelen görevler: açık görevler ya da tamamlananlar. */
  gorevler: readonly Gorev[];
  model: GorevlerModeli;
  secim: TopluSecim;
  /** Görev formunu sayfa tutar. Görünüm değişse de form tektir. */
  formAc: (istek: GorevFormIstegi) => void;
}) {
  const { t } = useTranslation();
  const { islem } = model;
  const gunCumlesi = useGunCumlesi();
  switch (gorunum) {
    case 'tablo':
      return (
        <>
          <Sayfali satirlar={gorevler} boyut={SAYFA_BOYUTU.tablo} tur="gorev">
            {(gorunen) => (
              <KayitTablosu
                denetim={model.denetim}
                baslik={t('crm:gorevler.tablo.baslik')}
                satirlar={gorunen.map((gorev) => ({
                  kod: gorev.kod,
                  adres: kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu),
                  kayit: gorev,
                }))}
                hucreler={HUCRELER}
                secim={secim.tabloSecimi(gorunen.map(secilenGorev))}
                bekliyor={model.yenileniyor}
                islemler={({ kayit }) => ({
                  kayit: gorevKaydi(kayit),
                  duzenle: () => formAc({ tur: 'duzenle', gorev: kayit }),
                })}
              />
            )}
          </Sayfali>
        </>
      );
    case 'pano':
      return <PanoGorunumu islem={islem} suzgec={model.suzgec} />;
    case 'bolunmus':
      return (
        <Bolunmus
          adres="/crm/gorevler"
          tur="gorev"
          ogeler={gorevler.map((gorev) => ({
            kod: gorev.kod,
            ad: gorev.baslik,
            alt: gorev.kayit_adi,
            etiket: <DurumRozeti gorev={gorev} />,
          }))}
          ayrinti={(kod) => (
            <Ayrinti
              key={kod}
              gorev={gorevler.find((g) => g.kod === kod)}
              islem={islem}
              formAc={formAc}
            />
          )}
          telefonListesi={
            <Sayfali satirlar={gorevler} boyut={SAYFA_BOYUTU.kart} tur="gorev">
              {(gorunen) => (
                <ul className={stiller.liste} aria-label={t('crm:gorevler.bolunmus.liste')}>
                  {gorunen.map((gorev) => (
                    <li key={gorev.kod} className={stiller.huniAdimi} data-kod={gorev.kod}>
                      <Link
                        to={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
                        className={stiller.kayitBaglantisi}
                      >
                        {gorev.baslik}
                      </Link>
                      <p className={stiller.ikincilCumle}>{gorev.kayit_adi}</p>
                      <p className={stiller.cumle}>{gunCumlesi(gorev)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Sayfali>
          }
          metinler={{
            liste: t('crm:gorevler.bolunmus.liste'),
            ayrinti: t('crm:gorevler.bolunmus.ayrinti'),
            telefon: t('crm:gorevler.bolunmus.telefon'),
            secin: t('crm:gorevler.bolunmus.secin'),
          }}
        />
      );
    case 'takvim':
      return <TakvimGorunumu adres="/crm/gorevler" olay="gorev" />;
    case 'zaman':
      return (
        <IsCizelgesi
          liste="gorev"
          adres="/crm/gorevler"
          metinler={{
            bolge: t('crm:gorevler.cizelge.bolge'),
            tablo: t('crm:gorevler.cizelge.tablo'),
            satir: t('crm:gorevler.cizelge.satir'),
            liste: t('crm:gorevler.cizelge.liste'),
            bilgi: t('crm:gorevler.cizelge.bilgi'),
          }}
        />
      );
    case 'pivot':
      return (
        <SayimGorunumu
          liste="gorev"
          metinler={{
            bolge: t('crm:gorevler.sayim.bolge'),
            altBaslik: t('crm:gorevler.sayim.altBaslik'),
            ozet: (adet) => t('crm:gorevler.sayim.ozet', { sayi: adet }),
            bos: t('crm:gorevler.sayim.bos'),
          }}
        />
      );
    case 'huni':
      return (
        <ListeHunisi
          liste="gorev"
          metinler={{
            adimlar: t('crm:gorevler.huni.adimlar'),
            bilgi: t('crm:gorevler.huni.bilgi'),
          }}
        />
      );
  }
}
