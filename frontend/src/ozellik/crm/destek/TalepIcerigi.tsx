import { Bubble, type BubbleItemType } from '@ant-design/x';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { Dosyalar } from '../ortak/Dosyalar';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import { useFormSemasiSorgusu } from '../sorgular';
import type { TalepKarti } from './model';
import type { TalepModeli } from './useTalep';

const HAZIR_YOK = 'yok';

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
          footer: <span className={stiller.balonAlti}>{satir.zamanCumlesi}</span>,
          classNames: { content: stiller.balon },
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

/** Yanıt kutusu. Form sunucunun şemasından çizilir. Gönder düğmesi sayfanın tek ana düğmesidir. */
function YanitFormu({ model }: { model: TalepModeli }) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu('destek-yanit');
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (!sema) {
    return (
      <HataDurumu
        baslik={t('crm:islem.semaHatasi')}
        tekrarDene={() => void sorgu.refetch()}
        yuzey="yok"
      />
    );
  }
  return (
    <>
      {model.hazirYanitlar.length > 0 ? (
        <MarkaliSecim
          // Seçim her doldurmadan sonra başa döner. Böylece aynı yanıt yeniden seçilebilir.
          key={`hazir-${model.yanitAnahtari}`}
          etiket={t('crm:destek.talep.hazirYanit')}
          defaultValue={HAZIR_YOK}
          onChange={(deger) => {
            if (deger !== HAZIR_YOK) void model.hazirYanitSec(deger);
          }}
          options={[
            { value: HAZIR_YOK, label: t('crm:destek.talep.hazirYanitYok') },
            ...model.hazirYanitlar,
          ]}
        />
      ) : null}
      <SemaForm
        key={model.yanitAnahtari}
        sema={sema}
        baslangic={model.yanitBaslangici}
        onDegis={model.yanitDegis}
        onGonder={(alanlar) => void model.yanitGonder(alanlar)}
        gonderEtiketi={t('crm:destek.talep.yanitGonder')}
        devreDisi={model.yanitGidiyor}
        formKimligi="crm-destek-yanit"
      />
    </>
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
      </section>

      <Bolum baslik={t('crm:destek.talep.yazismaBasligi')}>
        <Yazisma model={model} />
      </Bolum>

      <Bolum baslik={t('crm:destek.talep.yanitBasligi')}>
        {model.yanitlanabilir ? (
          <>
            <p className={stiller.ikincilCumle}>{t('crm:destek.talep.yanitAciklama')}</p>
            <YanitFormu model={model} />
          </>
        ) : (
          <BilgiKutusu>{t('crm:destek.talep.saltOkur')}</BilgiKutusu>
        )}
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </Bolum>

      {model.yanitlanabilir ? (
        <Bolum baslik={t('crm:destek.talep.islemBasligi')}>
          {model.gecisler.length > 0 ? (
            <div className={stiller.eylemler}>
              {model.gecisler.map((gecis) => (
                <IkincilDugme
                  key={gecis.kod}
                  disabled={model.degisiyor}
                  onClick={() => model.durumDegistir(gecis.kod)}
                >
                  {gecis.etiket}
                </IkincilDugme>
              ))}
            </div>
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
