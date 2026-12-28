import type { TFunction } from 'i18next';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { tarih } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { paraMetni } from '../ortak/model';
import type { TeklifBaslangici } from '../sorgular';
import paketStilleri from './Paketler.module.css';
import type { YeniTeklifModeli } from './useYeniTeklif';

const secenekYazisi = (t: TFunction, teklif: TeklifBaslangici): string =>
  t('crm:teklif.eski.secenek', {
    kurum: teklif.kurum_adi,
    kod: teklif.kod,
    tarih: tarih(teklif.olusturma_tarihi),
    tutar:
      teklif.genel_toplam === null
        ? t('crm:teklif.paket.sayi', { sayi: teklif.paket_sayisi })
        : t('crm:teklif.toplam', { tutar: paraMetni(teklif.genel_toplam, teklif.para_birimi) }),
  });

/**
 * Yeni teklifi eski bir teklifle başlatır. Satışçı aynı paketleri her müşteri için baştan yazmaz.
 * Listede yalnız kullanıcının görebildiği teklifler vardır. Listeyi ve aramayı sunucu verir.
 */
export function EskiTeklifSecimi({ model }: { model: YeniTeklifModeli }) {
  const { t } = useTranslation();
  const kutuKimligi = useId();
  const { eskiTeklifler, kaynak } = model;
  if (!model.eskiTeklifSecilir && !model.eskiTeklifHatasi) return null;
  // Basılan düğme kaybolabilir. Odak seçim kutusuna döner.
  const yapVeDon = (islem: () => void) => () => {
    islem();
    document.getElementById(kutuKimligi)?.focus();
  };
  const secenekler = eskiTeklifler.map((x) => ({ value: x.kod, label: secenekYazisi(t, x) }));
  // Arama değişince seçilen teklif listede olmayabilir. Kutu yine de teklifin numarasını yazar.
  if (kaynak && !secenekler.some((x) => x.value === kaynak.kod)) {
    secenekler.unshift({ value: kaynak.kod, label: kaynak.kod });
  }
  return (
    <div className={stiller.cumleler}>
      {model.eskiTeklifHatasi ? (
        <>
          <p className={stiller.hataSatiri} role="alert">
            {t('crm:teklif.eski.yuklenemedi')}
          </p>
          <EylemSatiri>
            <IkincilDugme loading={model.eskiTeklifBekliyor} onClick={model.eskiTeklifTekrarDene}>
              {t('crm:teklif.eski.tekrarDeneyin')}
            </IkincilDugme>
          </EylemSatiri>
        </>
      ) : null}
      {model.eskiTeklifSecilir ? (
        <>
          <MarkaliSecim
            id={kutuKimligi}
            etiket={t('crm:teklif.eski.etiket')}
            placeholder={t('crm:teklif.eski.secin')}
            value={kaynak?.kod ?? undefined}
            options={secenekler}
            showSearch={{ filterOption: false, onSearch: model.eskiTeklifAra }}
            notFoundContent={
              model.eskiTeklifAraniyor
                ? t('crm:teklif.eski.araniyor')
                : t('crm:teklif.eski.bulunamadi')
            }
            // Telefonda uzun ad satıra bölünür. Aynı müşterinin teklifleri birbirinden ayrılır.
            optionRender={(secenek) => (
              <span className={paketStilleri.eskiTeklif}>{secenek.label}</span>
            )}
            onChange={model.eskiTeklifleDoldur}
          />
          <p className={stiller.ikincilCumle}>{t('crm:teklif.eski.aciklama')}</p>
          {model.eskiTeklifDevamiVar ? (
            <p className={stiller.ikincilCumle}>{t('crm:teklif.eski.devami')}</p>
          ) : null}
        </>
      ) : null}
      <div role="status" className={stiller.cumleler}>
        {kaynak ? (
          <>
            <p className={stiller.cumle}>{t('crm:teklif.eski.doldu', { kod: kaynak.kod })}</p>
            <p className={stiller.cumle}>{t('crm:teklif.eski.gelmeyen')}</p>
            {kaynak.yaziVar ? (
              <>
                <p className={stiller.cumle}>{t('crm:teklif.eski.yaziyiOkuyun')}</p>
                <p className={stiller.cumle}>{t('crm:teklif.eski.sayiUyarisi')}</p>
              </>
            ) : null}
            {kaynak.kapananUrunVar ? (
              <p className={stiller.cumle}>{t('crm:teklif.kapananUrun')}</p>
            ) : null}
          </>
        ) : null}
        {model.getirilebilir ? (
          <p className={stiller.cumle}>{t('crm:teklif.eski.geriAlindi')}</p>
        ) : null}
      </div>
      {model.geriAlinabilir || model.getirilebilir ? (
        <EylemSatiri>
          {model.geriAlinabilir ? (
            <IkincilDugme onClick={yapVeDon(model.eskiTeklifiGeriAl)}>
              {t('crm:teklif.eski.geriAl')}
            </IkincilDugme>
          ) : null}
          {model.getirilebilir ? (
            <IkincilDugme onClick={yapVeDon(model.geriAlinaniGetir)}>
              {t('crm:teklif.eski.getir')}
            </IkincilDugme>
          ) : null}
        </EylemSatiri>
      ) : null}
    </div>
  );
}
