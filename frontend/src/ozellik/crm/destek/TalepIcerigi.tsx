import { Bubble, type BubbleItemType } from '@ant-design/x';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import stiller from '../ortak/crm.module.css';
import { Dosyalar } from '../ortak/Dosyalar';
import { IslemDurumu } from '../ortak/GorevListesi';
import { GonderimSonucu } from '../ortak/gonderim/GonderimSonucu';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import type { TalepKarti } from './model';
import type { TalepModeli } from './useTalep';
import yanitStilleri from './yanit.module.css';
import { YanitBolumu } from './YanitBolumu';

/**
 * Talebin yazışması. Ant Design X balonlarıyla çizilir. Burası yapay zekâ sohbeti değildir.
 * Müşterinin mesajı solda, ekibin yanıtı sağda durur. İç not ve olay başlığıyla ayrılır.
 * Metin düz yazı olarak basılır. Sunucu HTML etiketlerini temizler.
 */
function Yazisma({ model }: { model: TalepModeli }) {
  const { t } = useTranslation();
  const ogeler = useMemo<BubbleItemType[]>(
    () =>
      model.akis.map((satir) => {
        const bizden = satir.tur === 'yanit' || satir.tur === 'ic-not';
        let variant: 'filled' | 'outlined' | 'shadow' | 'borderless' = 'outlined';
        if (satir.tur === 'yanit') variant = 'filled';
        else if (satir.tur === 'ic-not') variant = 'shadow';
        else if (satir.tur === 'olay') variant = 'borderless';
        return {
          key: satir.kod,
          role: satir.tur,
          placement: bizden ? 'end' : 'start',
          content: satir.metin,
          variant,
          shape: 'corner',
          header: <span className={stiller.balonUstu}>{satir.baslik}</span>,
          footer: (
            <div className={stiller.balonAlti}>
              {satir.eklerCumlesi ? (
                <span className={yanitStilleri.balonEkleri}>{satir.eklerCumlesi}</span>
              ) : null}
              {satir.zamanCumlesi}
              {satir.gonderim ? <GonderimSonucu gonderim={satir.gonderim} gecmiste /> : null}
            </div>
          ),
          classNames: {
            content:
              satir.tur === 'ic-not'
                ? `${stiller.balon} ${yanitStilleri.notBalonu}`
                : stiller.balon,
          },
        };
      }),
    [model.akis],
  );
  if (model.akis.length === 0) {
    return <p className={stiller.ikincilCumle}>{t('crm:destek.talep.yazismaBos')}</p>;
  }
  return (
    <div role="log" aria-label={t('crm:destek.talep.yazisma')} className={stiller.gunluk}>
      <Bubble.List items={ogeler} autoScroll={false} rootClassName={stiller.balonListesi} />
    </div>
  );
}

/**
 * Bir destek talebinin içeriği. Talep sayfası ve "Liste ve ayrıntı" görünümü aynı içeriği kullanır.
 * Önce durum ve sıranın kimde olduğu, sonra yazışma ve yanıt kutusu, sonra işlemler gelir.
 */
export function TalepIcerigi({ model, talep }: { model: TalepModeli; talep: TalepKarti }) {
  const { t } = useTranslation();
  return (
    <>
      <section className={stiller.yuzey} aria-label={talep.konu}>
        <h2 className={stiller.kayitAdi}>{talep.konu}</h2>
        <p className={stiller.cumle}>{talep.musteriCumlesi}</p>
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={talep.etiket} metin={talep.durumAdi} />
          <DurumEtiketi durum="taslak" metin={talep.oncelikAdi} />
          <DurumEtiketi durum="taslak" metin={talep.kategoriAdi} />
        </div>
        <p className={stiller.cumle}>{talep.bekleyenCumlesi}</p>
        <p className={stiller.cumle}>{talep.slaCumlesi}</p>
        <p className={stiller.ikincilCumle}>{talep.sorumluCumlesi}</p>
        {model.ustlenilebilir ? (
          <EylemSatiri>
            <IkincilDugme loading={model.ustleniliyor} onClick={() => void model.ustlen()}>
              {t('crm:destek.talep.ustlen')}
            </IkincilDugme>
          </EylemSatiri>
        ) : null}
        <IslemDurumu sonuc={model.ustlenmeSonucu} hata={model.ustlenmeHatasi} />
      </section>

      <Bolum baslik={t('crm:destek.talep.yazismaBasligi')}>
        <Yazisma model={model} />
      </Bolum>

      <Bolum baslik={t('crm:destek.talep.yanitBasligi')}>
        {model.yanitlanabilir ? (
          <YanitBolumu model={model.yanit} />
        ) : (
          <BilgiKutusu>{t('crm:destek.talep.saltOkur')}</BilgiKutusu>
        )}
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </Bolum>

      {model.yanitlanabilir ? (
        <Bolum baslik={t('crm:destek.talep.islemBasligi')}>
          <p className={stiller.cumle}>{model.durumAciklamasi}</p>
          {model.gecisler.length > 0 ? (
            <EylemSatiri>
              {model.gecisler.map((gecis) => (
                <IkincilDugme
                  key={gecis.kod}
                  disabled={model.degisiyor}
                  onClick={() => model.durumDegistir(gecis.kod)}
                >
                  {gecis.etiket}
                </IkincilDugme>
              ))}
            </EylemSatiri>
          ) : null}
          <MarkaliSecim
            etiket={t('crm:destek.talep.oncelikEtiketi')}
            value={talep.oncelik}
            onChange={(deger) => model.oncelikDegistir(deger)}
            options={model.oncelikSecenekleri}
          />
          {model.sorumluSecenekleri.length > 0 ? (
            <MarkaliSecim
              etiket={t('crm:destek.talep.sorumluEtiketi')}
              value={model.seciliSorumlu}
              onChange={(deger) => model.sorumluDegistir(deger)}
              options={model.sorumluSecenekleri}
              virtual={false}
            />
          ) : null}
        </Bolum>
      ) : null}

      {/* Talebin dosyaları. Aday, fırsat, kişi ve kurum sayfasındaki bölümün aynısıdır. */}
      <Dosyalar kayitTuru="talep" kayitKodu={talep.kod} />

      <Bolum baslik={t('crm:destek.talep.baglarBasligi')}>
        {model.baglar.length === 0 ? (
          <p className={stiller.ikincilCumle}>{t('crm:destek.talep.bagYok')}</p>
        ) : (
          <ul className={stiller.huniAdimlari} aria-label={t('crm:destek.talep.baglarBasligi')}>
            {model.baglar.map((bag) => (
              <li key={bag.adres}>
                <Link to={bag.adres} className={stiller.kayitBaglantisi}>
                  {bag.metin}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Bilgiler bilgiler={model.bilgiler} />
      </Bolum>
    </>
  );
}
