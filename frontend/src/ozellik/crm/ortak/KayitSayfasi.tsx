import { Timeline } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarih } from '@/uygulama/bicim';
import type { Hareket, Oneri } from '../sorgular';
import { GonderimSonucu } from './gonderim/GonderimSonucu';
import stiller from './crm.module.css';
import type { SayfaDurumu } from './model';
import { AltCubukluSayfa } from './altCubuk/AltEylemCubugu';
import { Bolum } from './parcalar';
import { Sayfali } from './Sayfali';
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
export function Oneriler({ oneriler }: { oneriler: readonly Oneri[] }) {
  const { t } = useTranslation();
  if (oneriler.length === 0) return null;
  return (
    <Bolum baslik={t('crm:oneriler.baslik')}>
      <NumaraliAdimlar
        adimlar={oneriler.map((oneri) => ({ metin: `${oneri.metin} ${oneri.neden}` }))}
      />
      <p className={stiller.ikincilCumle}>{t('crm:oneriler.kaynak')}</p>
    </Bolum>
  );
}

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
  return (
    <Bolum baslik={t('crm:gecmis.baslik')}>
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
                    <span className={stiller.gecmisTarihi}>{tarih(hareket.tarih)}</span>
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
    </Bolum>
  );
}
