import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { sayi, tarih } from '@/uygulama/bicim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import stiller from '../ortak/crm.module.css';
import { GorevListesi, kayitAdresi } from '../ortak/GorevListesi';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { isZamaniCumlesi, zamanAdi, ZAMAN_ETIKETI } from '../ortak/model';
import { KayitKarti } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { GorevIslemi } from '../ortak/useGorevIslemi';
import { useGorevlerSorgusu, type Gorev } from '../sorgular';
import type { GorevGorunumu } from './gorunumler';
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

function Tablo({ gorevler }: { gorevler: readonly Gorev[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<Gorev>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'gorev',
          baslik: t('crm:gorevler.tablo.gorev'),
          deger: (s) => s.baslik,
          tur: 'metin',
          birincil: true,
        },
        {
          anahtar: 'gun',
          baslik: t('crm:gorevler.tablo.gun'),
          deger: (s) => tarih(s.bitis_tarihi),
        },
        {
          anahtar: 'durum',
          baslik: t('crm:gorevler.tablo.durum'),
          deger: (s) => <DurumRozeti gorev={s} />,
          tur: 'durum',
        },
        { anahtar: 'kayit', baslik: t('crm:gorevler.tablo.kayit'), deger: (s) => s.kayit_adi },
        {
          anahtar: 'sorumlu',
          baslik: t('crm:gorevler.tablo.sorumlu'),
          deger: (s) => s.sorumlu_adi,
        },
        {
          anahtar: 'takvim',
          baslik: t('crm:gorevler.tablo.takvim'),
          deger: (s) => (s.takvimde ? t('crm:gorevler.takvimde') : t('crm:gorevler.takvimdeDegil')),
        },
      ],
      satirlar: [...gorevler],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => kayitAdresi(s.kayit_turu, s.kayit_kodu),
    }),
    [gorevler, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:gorevler.tablo.baslik')} aiDugmesi={false} />;
}

/** Bir görevin kartı. Başlık görevin bağlı olduğu kaydı açar. */
function GorevKarti({
  gorev,
  seviye,
  suruklenir,
}: {
  gorev: Gorev;
  seviye?: 3 | 4;
  suruklenir?: boolean;
}) {
  const gunCumlesi = useGunCumlesi();
  return (
    <KayitKarti
      kod={gorev.kod}
      adres={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
      baslik={gorev.baslik}
      seviye={seviye}
      suruklenir={suruklenir}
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
function PanoGorunumu({ yazabilir }: { yazabilir: boolean }) {
  const { t } = useTranslation();
  const sorgu = useGorevlerSorgusu(null);
  const tasima = useGorevTasima();
  return (
    <SorguDurumu sorgu={sorgu}>
      {(veri) => (
        <GrupPanosu
          liste="gorev"
          etiket={t('crm:gorevler.pano.etiket')}
          kartlar={veri.gorevler}
          sayiCumlesi={(adet) => t('crm:gorevler.pano.sayi', { sayi: sayi(adet) })}
          kartCiz={(gorev, suruklenir) => (
            <GorevKarti key={gorev.kod} gorev={gorev} seviye={4} suruklenir={suruklenir} />
          )}
          // Yazamayan kullanıcı kartı sürükleyemez. Pano yalnız okunur.
          tasima={
            yazabilir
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
  );
}

/** Seçili görevin ayrıntısı. Görev buradan tamamlanır ve kaydı buradan açılır. */
function Ayrinti({ gorev, islem }: { gorev: Gorev | undefined; islem: GorevIslemi }) {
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
  islem,
}: {
  gorunum: Exclude<GorevGorunumu, 'liste'>;
  /** Sayfadaki seçime göre gelen görevler: açık görevler ya da tamamlananlar. */
  gorevler: readonly Gorev[];
  islem: GorevIslemi;
}) {
  const { t } = useTranslation();
  const gunCumlesi = useGunCumlesi();
  switch (gorunum) {
    case 'tablo':
      return (
        <Sayfali satirlar={gorevler} boyut={SAYFA_BOYUTU.tablo} tur="gorev">
          {(gorunen) => <Tablo gorevler={gorunen} />}
        </Sayfali>
      );
    case 'pano':
      return <PanoGorunumu yazabilir={islem.yazabilir} />;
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
            <Ayrinti key={kod} gorev={gorevler.find((g) => g.kod === kod)} islem={islem} />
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
