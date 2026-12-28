import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import crmStilleri from '../ortak/crm.module.css';
import { kayitAdresi } from '../ortak/GorevListesi';
import { KodluMetin } from '../ortak/KodluMetin';
import { ListePenceresi } from '../ortak/liste/ListePenceresi';
import { FarkliAlan, KalacakKayit } from './KarsilastirmaPenceresi';
import stiller from './mukerrer.module.css';
import type { BenzerBirlestirmeModeli, BenzerOzeti } from './useBenzerBirlestirme';

const kayitAdi = ({ ad, kod }: { ad: string; kod: string }) => `${ad}, ${kod}`;

/** Kalan kaydın adı. Düzenlemede silinecek kayıt da yazar. */
function KalanCumlesi({ ozet: { kalan, silinen } }: { ozet: BenzerOzeti }) {
  const { t } = useTranslation();
  return (
    <p className={stiller.metin}>
      <KodluMetin
        metin={
          silinen
            ? t('crm:benzer.kalirSilinir', { kalan: kayitAdi(kalan), silinen: kayitAdi(silinen) })
            : t('crm:benzer.kalir', { kalan: kayitAdi(kalan) })
        }
      />
    </p>
  );
}

/** Kalan kayıtta neyin değişeceği. Uyarı ve pencere aynı cümleleri yazar. */
function useAyrintilar(ozet: BenzerOzeti | undefined): string[] {
  const { t } = useTranslation();
  if (!ozet) return [];
  const { eklenenler, tasinanlar, notaYazilanlar, gecmeyenler } = ozet;
  return [
    // Kullanıcının seçemediği değişiklik önce yazar.
    ...ozet.degisenler.map((d) => t('crm:benzer.degisir', d)),
    ...(eklenenler.length > 0
      ? [t('crm:benzer.eklenir', { bilgiler: eklenenler.join(', ') })]
      : []),
    ...(tasinanlar.length > 0
      ? [t('crm:benzer.tasinir', { kayitlar: tasinanlar.join(', ') })]
      : []),
    ...(notaYazilanlar.length > 0
      ? [t('crm:benzer.notaYazilir', { bilgiler: notaYazilanlar.join(', ') })]
      : []),
    ...(gecmeyenler.length > 0
      ? [t('crm:benzer.gecmez', { bilgiler: gecmeyenler.join(', ') })]
      : []),
    ...ozet.iptalIsler.map((baslik) => t('crm:mukerrer.iptalIs', { baslik })),
  ];
}

/** Uyarıdaki özet. Kullanıcı düğmeye basmadan önce okur. */
export function BirlestirmeOzeti({ ozet }: { ozet: BenzerOzeti }) {
  const { t } = useTranslation();
  const ayrintilar = useAyrintilar(ozet);
  return (
    <>
      <KalanCumlesi ozet={ozet} />
      {ayrintilar.map((cumle) => (
        <p key={cumle} className={stiller.metin}>
          {cumle}
        </p>
      ))}
      <p className={stiller.uyari}>{t('crm:mukerrer.geriAlinmaz')}</p>
    </>
  );
}

/** Sonuç bilinmiyor. Kullanıcı kalan kayda yeni sekmede bakar. Yazdıkları bu sekmede durur. */
export function BelirsizSonuc({
  belirsiz,
}: {
  belirsiz: NonNullable<BenzerBirlestirmeModeli['belirsiz']>;
}) {
  const { t } = useTranslation();
  const kutu = useRef<HTMLDivElement>(null);
  // Pencere aşağı kaydırılmış olabilir. Odak cümleye gelir, cümle görünür.
  useEffect(() => kutu.current?.focus(), []);
  return (
    <div ref={kutu} tabIndex={-1} role="alert" className={stiller.satirSecenegi}>
      <p className={stiller.hata}>{t('crm:benzer.belirsiz')}</p>
      <Link
        to={kayitAdresi(belirsiz.tur, belirsiz.kod)}
        target="_blank"
        className={crmStilleri.kayitBaglantisi}
      >
        <span>
          <KodluMetin metin={t('crm:benzer.yeniSekmedeAcin', { ad: kayitAdi(belirsiz) })} />
        </span>
      </Link>
    </div>
  );
}

/**
 * Formu benzer kayıtla birleştirme penceresi. Tek adımdır.
 * Önce hangi kaydın kalacağı ve işlemin geri alınmayacağı yazar. Düzenlemede kalan aday orada seçilir.
 * Sonra yalnız çakışan bilgiler sorulur. En sonda kalan kayıttaki değişiklikler yazar.
 */
export function BenzerPenceresi({
  vm,
  kapaninca,
}: {
  vm: BenzerBirlestirmeModeli;
  /** Pencere bütünüyle kalkınca çağrılır. */
  kapaninca: () => void;
}) {
  const { t } = useTranslation();
  const { model } = vm;
  const ayrintilar = useAyrintilar(model?.ozet);
  const hata = useRef<HTMLParagraphElement>(null);
  // Pencere aşağı kaydırılmış olabilir. Odak hata cümlesine gelir, cümle görünür.
  useEffect(() => {
    if (vm.hata) hata.current?.focus();
  }, [vm.hata]);
  const soruVar = model !== null && model.cakisanlar.length > 0;
  return (
    <ListePenceresi
      acik={vm.pencereAcik}
      kapat={vm.pencereyiKapat}
      mesgul={vm.birlesiyor}
      kapaninca={kapaninca}
      baslik={soruVar ? t('crm:benzer.secin') : t('crm:mukerrer.onayBaslik')}
      genislik="44rem"
      alt={
        <div className={stiller.pencereAlti}>
          <IkincilDugme onClick={vm.pencereyiKapat} disabled={vm.birlesiyor}>
            {t('crm:mukerrer.vazgec')}
          </IkincilDugme>
          <AnaDugme
            onClick={vm.birlestir}
            loading={vm.birlesiyor || vm.tazeleniyor}
            disabled={!model || model.engel !== null}
          >
            {t('crm:mukerrer.onayla')}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.pencere}>
        {vm.hata ? (
          <p ref={hata} tabIndex={-1} className={stiller.hata} role="alert">
            {vm.hata}
          </p>
        ) : null}
        {vm.belirsiz ? <BelirsizSonuc belirsiz={vm.belirsiz} /> : null}
        {vm.adayEski ? (
          <p className={stiller.metin} role="alert">
            {t('crm:benzer.adayDegisti')}
          </p>
        ) : (
          <SorguDurumu sorgu={vm.sorgu}>
            {() => {
              if (!model) return null;
              if (model.engel) {
                return (
                  <UyariKutusu baslik={t('crm:mukerrer.birlesmez')} yuzey="yok">
                    <p className={stiller.metin}>{model.engel}</p>
                  </UyariKutusu>
                );
              }
              return (
                <>
                  <section className={stiller.bolum}>
                    {model.duzenleme ? null : <KalanCumlesi ozet={model.ozet} />}
                    <p className={stiller.uyari}>{t('crm:mukerrer.geriAlinmaz')}</p>
                    {model.duzenleme ? (
                      <KalacakKayit model={model} sec={vm.kalaniSec} sonucYaz />
                    ) : null}
                  </section>
                  {soruVar ? (
                    <section className={stiller.bolum}>
                      <p className={stiller.metin}>{t('crm:benzer.secinAciklama')}</p>
                      {model.cakisanlar.map((alan) => (
                        <FarkliAlan key={alan.kod} alan={alan} sec={vm.degerSec} />
                      ))}
                    </section>
                  ) : null}
                  {ayrintilar.length > 0 ? (
                    <section className={stiller.bolum}>
                      <h3 className={stiller.bolumBasligi}>{t('crm:benzer.neOlur')}</h3>
                      {ayrintilar.map((cumle) => (
                        <p key={cumle} className={stiller.metin}>
                          {cumle}
                        </p>
                      ))}
                    </section>
                  ) : null}
                </>
              );
            }}
          </SorguDurumu>
        )}
      </div>
    </ListePenceresi>
  );
}
