import { useNavigate, useRouterState } from '@tanstack/react-router';
import { Timeline } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { SayfaBasligi, SayfaKapsami } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarih } from '@/uygulama/bicim';
import type { Hareket, Oneri } from '../sorgular';
import { GonderimSonucu } from './gonderim/GonderimSonucu';
import stiller from './crm.module.css';
import { FormCekmecesi } from './FormCekmecesi';
import { kisalt, type SayfaDurumu } from './model';
import { silmeIste } from './silme/depo';
import { useYaziSilmeYetkisi } from './silme/useSilmeYetkisi';
import silmeStilleri from './silme/silme.module.css';
import { useGorusmeDuzelt } from './silme/sorgular';
import { YaziDugmeleri } from './silme/YaziDugmeleri';
import { AltCubukluSayfa } from './altCubuk/AltEylemCubugu';
import { Bolum } from './parcalar';
import { Sayfali } from './Sayfali';
import { useAcilisKaydi } from './useAcilisKaydi';
import { useIzinler } from './useIzinler';
import { ILK_OLAY, SAYFA_BOYUTU } from './useSayfalama';

export interface KayitSayfasiOzellikleri {
  /** Ekranın adı. Tek `<h1>` budur. */
  baslik: string;
  /** Ekranın cevapladığı soru. */
  soru: string;
  geri: { adres: string; metin: string };
  durum: SayfaDurumu;
  hataMesaji?: string;
  tekrarDene: () => void;
  /** Geri bağlantısının yanındaki geçişler. Örneğin önceki ve sıradaki aday. */
  gezinti?: ReactNode;
  /** Önceki sayfadan gelen sonuç. Kayıt yüklenirken de görünür. */
  bildirim?: ReactNode;
  /**
   * Çok adımlı sayfada kaydın adı ve açık adımın başlığı ekranın adını anlatır.
   * Ekranın adını ve sorusunu o zaman yalnız ekran okuyucu okur. İş ilk ekrana sığar.
   */
  adimli?: boolean;
  /** Kayıt hazırken çizilen içerik. */
  children: ReactNode;
}

/**
 * Bir kaydın veri durumları: yükleniyor, yetkisiz, bulunamadı ve hata.
 * Kayıt hazırsa içeriği çizer. Hata durumunda yeniden deneme yolu vardır.
 * Kayıt sayfası ve "Liste ve ayrıntı" görünümü aynı gövdeyi kullanır.
 */
export function KayitSayfasiGovdesi({
  durum,
  hataMesaji,
  tekrarDene,
  children,
}: Pick<KayitSayfasiOzellikleri, 'durum' | 'hataMesaji' | 'tekrarDene' | 'children'>) {
  const { t } = useTranslation();
  if (durum === 'yukleniyor')
    return <YukleniyorDurumu bicim="kayit" metin={t('crm:durum.yukleniyor')} />;
  if (durum === 'yasak') {
    return <HataDurumu baslik={t('crm:durum.yetkiYok')} aciklama={hataMesaji} />;
  }
  if (durum === 'bulunamadi') {
    return (
      <BosDurum baslik={t('crm:durum.bulunamadi')} aciklama={t('crm:durum.bulunamadiAciklama')} />
    );
  }
  if (durum === 'hata') {
    return (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={hataMesaji}
        tekrarDene={tekrarDene}
      />
    );
  }
  return <div className={stiller.kayit}>{children}</div>;
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Kayıt birleştirmeyle açıldı: yeni kayıt formundan ya da aday düzenlemeden. */
    birlesti?: 'yeni' | 'duzenleme';
  }
}

/**
 * Birleştirmenin sonucu. Kalan kaydın başında bir kez yazar. Odak buraya gelir, ekran okuyucu okur.
 * İleti ekrana gelince tarayıcı geçmişinden silinir. Yenileme ve geri dönüş onu yeniden göstermez.
 */
function BirlestirmeSonucu() {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const pathname = useRouterState({ select: (durum) => durum.location.pathname });
  // Adres, sayfa değişmeden önce değişir. Silinen adayın sayfası iletiyi almaz, yeni sayfa beklenir.
  const gelen = useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation?.pathname === location.pathname ? location.state.birlesti : undefined,
  });
  const [sonuc, setSonuc] = useState<{ tur: 'yeni' | 'duzenleme'; yol: string } | null>(null);
  if (gelen && (sonuc?.tur !== gelen || sonuc.yol !== pathname)) {
    setSonuc({ tur: gelen, yol: pathname });
  }
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!gelen) return;
    kutu.current?.focus();
    void gezin({ to: pathname, replace: true, state: {}, resetScroll: false });
  }, [gelen, gezin, pathname]);
  if (sonuc?.yol !== pathname) return null;
  return (
    <div ref={kutu} tabIndex={-1} data-parca="birlestirme-sonucu">
      <BilgiKutusu>
        {sonuc.tur === 'yeni' ? t('crm:benzer.yeniBirlesti') : t('crm:benzer.adaylarBirlesti')}
      </BilgiKutusu>
    </div>
  );
}

/**
 * Bir kaydın sayfa iskeleti: geri bağlantısı, başlık ve kaydın gövdesi.
 * Telefonda geri bağlantısı altta sabittir. Sayfa ana düğmesini oraya `SabitAnaEylem` ile koyar.
 */
export function KayitSayfasi({
  baslik,
  soru,
  geri,
  durum,
  hataMesaji,
  tekrarDene,
  gezinti,
  bildirim,
  adimli = false,
  children,
}: KayitSayfasiOzellikleri) {
  return (
    <AltCubukluSayfa
      geri={geri}
      className={stiller.sayfa}
      hazir={durum === 'hazir' || durum === 'yukleniyor'}
      bekliyor={durum === 'yukleniyor'}
    >
      {(ust) => (
        <>
          {adimli ? (
            <header className={stiller.adimliBas} data-katalog="sayfa-basligi">
              {ust}
              {gezinti}
              <h1 className={stiller.gizli}>{baslik}</h1>
              <p className={stiller.gizli}>{soru}</p>
              <SayfaKapsami yalnizYeni />
            </header>
          ) : (
            <SayfaBasligi
              baslik={baslik}
              aciklama={soru}
              ust={
                gezinti ? (
                  <>
                    {ust}
                    {gezinti}
                  </>
                ) : (
                  ust
                )
              }
            />
          )}
          <BirlestirmeSonucu />
          {bildirim}
          <KayitSayfasiGovdesi durum={durum} hataMesaji={hataMesaji} tekrarDene={tekrarDene}>
            {children}
          </KayitSayfasiGovdesi>
        </>
      )}
    </AltCubukluSayfa>
  );
}

/**
 * Sıradaki adımlar. Adımları sunucudaki kural önerir, yapay zekâ kullanılmaz. Ekran öneriyi sistemin yaptığını yazar.
 * Adım bir işlem yapmaz. Yalnız yol gösterir.
 */
export function Oneriler({
  oneriler,
  baslik,
  kaynak,
}: {
  oneriler: readonly Oneri[];
  /** Çok adımlı sayfada "adım" yalnız iş adımlarını anlatır. Öneriler orada başka adla yazar. */
  baslik?: string;
  kaynak?: string;
}) {
  const { t } = useTranslation();
  if (oneriler.length === 0) return null;
  return (
    <Bolum baslik={baslik ?? t('crm:oneriler.baslik')}>
      <NumaraliAdimlar
        adimlar={oneriler.map((oneri) => ({ metin: `${oneri.metin} ${oneri.neden}` }))}
      />
      <p className={stiller.ikincilCumle}>{kaynak ?? t('crm:oneriler.kaynak')}</p>
    </Bolum>
  );
}

const yazi = (hareket: Hareket) => hareket.ozet ?? hareket.cumle;

/**
 * Kaydın geçmişi. Yeni olay üsttedir. Cümleyi sunucu kurar.
 * Görüşmenin özeti ve notun metni cümlenin altında yazar.
 * Bağlı posta kutusundan düşen e-posta etiketiyle, göndereniyle, konusuyla ve kısa alıntısıyla yazar.
 * `kayitGoster` doğruysa her olayın hangi kayda ait olduğu da yazar.
 * Önce son olaylar görünür. "Daha fazla gösterin" düğmesi eskileri açar. Böylece telefonda sayfa uzamaz.
 * Kişi ve kurum sayfası müşterinin bütün geçmişini böyle tek akışta gösterir.
 */
export function Gecmis({
  hareketler,
  kayitGoster = false,
}: {
  hareketler: readonly Hareket[];
  kayitGoster?: boolean;
}) {
  const { t } = useTranslation();
  const silmeAcik = useYaziSilmeYetkisi();
  const duzeltme = useGorusmeDuzelt();
  const [duzeltilen, setDuzeltilen] = useState<Hareket | null>(null);
  const [acik, setAcik] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const { yazabilir } = useIzinler();
  // Yalnız elle yazılan görüşmenin sürümü vardır. Eski sunucu izinleri göndermez, o zaman cümle yazmaz.
  const kapali = yazabilir ? hareketler.filter((h) => h.duzenlenebilir === false) : [];
  const sistemVar = kapali.some((h) => h.surum === undefined);
  const baskasininVar = kapali.some((h) => h.surum !== undefined);
  const guncel = hareketler.find((h) => h.kod === duzeltilen?.kod);
  const acilis = useAcilisKaydi(
    acik,
    guncel
      ? { degerler: { tur: guncel.tur, ozet: guncel.ozet ?? '' }, surum: guncel.surum ?? '' }
      : null,
  );
  return (
    <Bolum baslik={t('crm:gecmis.baslik')}>
      <p role="status" className={stiller.gizli}>
        {sonuc ?? ''}
      </p>
      {sistemVar || baskasininVar ? (
        <p className={stiller.ikincilCumle} data-parca="gecmis-nedeni">
          {sistemVar && baskasininVar
            ? t('crm:gecmis.neden.ikisi')
            : sistemVar
              ? t('crm:gecmis.neden.sistem')
              : t('crm:gecmis.neden.baskasi')}
        </p>
      ) : null}
      {hareketler.length === 0 ? (
        <p className={stiller.ikincilCumle}>{t('crm:gecmis.bos')}</p>
      ) : (
        <Sayfali satirlar={hareketler} ilk={ILK_OLAY} boyut={SAYFA_BOYUTU.olay} tur="olay">
          {(gorunen) => (
            <Timeline
              className={stiller.gecmis}
              items={gorunen.map((hareket) => ({
                key: hareket.kod,
                content: (
                  <div
                    className={stiller.cumleler}
                    data-kod={hareket.kod}
                    data-tur={hareket.tur}
                    // Düğmeden sonra odak yeni gelen ilk olaya taşınır.
                    tabIndex={-1}
                    data-posta={hareket.eposta?.yon}
                  >
                    {/* Bağlı posta kutusundan düşen ileti kendi etiketiyle ayrılır. */}
                    {hareket.eposta ? (
                      <div className={stiller.etiketler}>
                        <DurumEtiketi
                          durum={hareket.eposta.yon === 'gelen' ? 'acik' : 'taslak'}
                          metin={hareket.eposta.etiket}
                        />
                        <span className={stiller.ikincilCumle}>{hareket.eposta.kutu_adi}</span>
                      </div>
                    ) : null}
                    <span className={stiller.cumle}>{hareket.cumle}</span>
                    {hareket.eposta ? (
                      <>
                        <span className={stiller.cumle}>
                          {t('crm:gecmis.gonderen', { gonderen: hareket.eposta.gonderen })}
                        </span>
                        <span className={stiller.cumle}>
                          {t('crm:gecmis.konu', { konu: hareket.eposta.konu })}
                        </span>
                        <q className={stiller.ikincilCumle}>{hareket.eposta.alinti}</q>
                      </>
                    ) : null}
                    {hareket.ozet && !hareket.eposta ? (
                      <span className={stiller.cumle}>{hareket.ozet}</span>
                    ) : null}
                    {hareket.gonderim ? (
                      <GonderimSonucu gonderim={hareket.gonderim} gecmiste />
                    ) : null}
                    <div className={silmeStilleri.gecmisAlti}>
                      <span className={stiller.gecmisTarihi}>{tarih(hareket.tarih)}</span>
                      {/* Sistemin yazdığı satır değişmez. O satırda sunucu bu izinleri vermez. */}
                      <YaziDugmeleri
                        duzelt={
                          hareket.duzenlenebilir
                            ? {
                                ad: t('crm:gecmis.duzeltAdi', { metin: kisalt(yazi(hareket)) }),
                                tikla: () => {
                                  setSonuc(null);
                                  setDuzeltilen(hareket);
                                  setAcik(true);
                                },
                              }
                            : null
                        }
                        sil={
                          silmeAcik && hareket.silinebilir
                            ? {
                                ad: t('crm:gecmis.silAdi', { metin: kisalt(yazi(hareket)) }),
                                tikla: () =>
                                  silmeIste({
                                    tur: 'hareketler',
                                    kod: hareket.kod,
                                    ad: kisalt(yazi(hareket)),
                                    surum: hareket.surum ?? null,
                                  }),
                              }
                            : null
                        }
                      />
                    </div>
                    {kayitGoster ? (
                      <span className={stiller.gecmisTarihi}>
                        {t('crm:gecmis.kayit', { ad: hareket.kayit_adi })}
                      </span>
                    ) : null}
                  </div>
                ),
              }))}
            />
          )}
        </Sayfali>
      )}
      <FormCekmecesi
        acik={acik}
        kapat={() => setAcik(false)}
        baslik={t('crm:gecmis.duzeltBasligi')}
        form="gorusme"
        acilis={acilis}
        gonderEtiketi={t('crm:islem.gorusmeKaydet')}
        gonder={async (alanlar) => {
          if (!duzeltilen) return;
          await duzeltme.mutateAsync({
            kod: duzeltilen.kod,
            surum: acilis.surum,
            alanlar,
          });
          setSonuc(t('crm:gecmis.duzeltildi'));
        }}
      />
    </Bolum>
  );
}
