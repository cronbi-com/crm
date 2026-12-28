import { Checkbox, Drawer, Input, InputNumber, Radio, Switch } from 'antd';
import { useId, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { AlanKurucu } from './parcalar/alanKurucu';
import {
  ACIKLAMA_EN_COK,
  AD_EN_COK,
  ALT_SEVIYE_EN_COK,
  YENI_TUR_KIMLIKLERI as K,
  type Katki,
  type OdemeBicimi,
  type YeniTurModeli,
} from './useYeniTur';
import stiller from './YeniTurCekmecesi.module.css';

export interface YeniTurCekmecesiOzellikleri {
  acik: boolean;
  /** Masaüstünde çekmece sağdan açılır. Telefonda bütün ekranı kaplar. */
  genis: boolean;
  model: YeniTurModeli;
  kapat: () => void;
  /** Çekmece tamamen kapanınca çağrılır. Odak açan düğmeye döner. */
  kapandi: () => void;
}

const FORM_KIMLIGI = 'yeni-tur-formu';

/** Hatalı denetime odaklanır. Çizimden sonra çalışır. */
function odakla(kimlik: string) {
  requestAnimationFrame(() => document.getElementById(kimlik)?.focus());
}

/** Yeni ortak türü formu. Çekmece kendi yüzeyidir. Tek ana düğmesi "Türü ekleyin" düğmesidir. */
export function YeniTurCekmecesi({
  acik,
  genis,
  model,
  kapat,
  kapandi,
}: YeniTurCekmecesiOzellikleri) {
  const { t } = useTranslation();
  const kok = useId();
  const kimlik = (ad: string) => `${kok}-${ad}`;
  const { degerler, hatalar } = model;

  async function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    const sonuc = await model.gonder();
    if (!sonuc.gecerli) odakla(sonuc.ilkHata);
  }

  function katkiDegisti(katki: Katki, secili: boolean) {
    const diger = degerler.katkilar.filter((k) => k !== katki);
    model.katkilarDegistir(secili ? [...diger, katki] : diger);
  }

  const katkilar: { deger: Katki; ad: string; aciklama: string }[] = [
    {
      deger: 'tanistir',
      ad: t('yonetim-turler:yeniTur.katki.tanistir'),
      aciklama: t('yonetim-turler:yeniTur.katki.tanistirAciklama'),
    },
    {
      deger: 'kapatir',
      ad: t('yonetim-turler:yeniTur.katki.kapatir'),
      aciklama: t('yonetim-turler:yeniTur.katki.kapatirAciklama'),
    },
  ];

  const odemeler: { deger: OdemeBicimi; ad: string; aciklama: string }[] = [
    {
      deger: 'nakit',
      ad: t('yonetim-turler:yeniTur.odeme.nakit'),
      aciklama: t('yonetim-turler:yeniTur.odeme.nakitAciklama'),
    },
    {
      deger: 'ucretsiz_kullanim',
      ad: t('yonetim-turler:yeniTur.odeme.ucretsizKullanim'),
      aciklama: t('yonetim-turler:yeniTur.odeme.ucretsizKullanimAciklama'),
    },
    {
      deger: 'bordro',
      ad: t('yonetim-turler:yeniTur.odeme.bordro'),
      aciklama: t('yonetim-turler:yeniTur.odeme.bordroAciklama'),
    },
  ];

  const anahtarlar = [
    {
      ad: 'adGorunur',
      deger: degerler.adGorunur,
      degistir: model.adGorunurDegistir,
      etiket: t('yonetim-turler:yeniTur.adGorunur'),
    },
    {
      ad: 'toplamGorunur',
      deger: degerler.toplamGorunur,
      degistir: model.toplamGorunurDegistir,
      etiket: t('yonetim-turler:yeniTur.toplamGorunur'),
    },
    {
      ad: 'musteriAdiGorunur',
      deger: degerler.musteriAdiGorunur,
      degistir: model.musteriAdiGorunurDegistir,
      etiket: t('yonetim-turler:yeniTur.musteriAdiGorunur'),
    },
  ];

  const bolumBasligi = (sira: number, metin: string) => `${sira}. ${metin}`;

  return (
    <Drawer
      open={acik}
      onClose={kapat}
      afterOpenChange={(acildi) => {
        if (!acildi) kapandi();
      }}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 46rem)' : '100%'}
      title={t('yonetim-turler:yeniTur.baslik')}
      closable={{ 'aria-label': t('yonetim-turler:yeniTur.kapatin') }}
      classNames={{
        header: stiller.ust,
        title: stiller.baslik,
        body: stiller.govde,
        footer: stiller.alt,
        close: stiller.kapat,
      }}
      footer={
        <EylemSatiri>
          <AnaDugme htmlType="submit" form={FORM_KIMLIGI} loading={model.gonderiliyor}>
            {t('yonetim-turler:yeniTur.gonderin')}
          </AnaDugme>
          <IkincilDugme onClick={kapat}>{t('yonetim-turler:yeniTur.vazgecin')}</IkincilDugme>
        </EylemSatiri>
      }
    >
      <form id={FORM_KIMLIGI} className={stiller.form} noValidate onSubmit={gonder}>
        <p className={stiller.giris}>{t('yonetim-turler:yeniTur.giris')}</p>

        {model.sunucuHatasi ? (
          <div id={K.sunucuHatasi} tabIndex={-1} className={stiller.kutu}>
            <UyariKutusu baslik={t('yonetim-turler:yeniTur.sunucuBaslik')}>
              {model.sunucuHatasi}
            </UyariKutusu>
          </div>
        ) : null}

        {model.hataSayisi > 0 ? (
          <div id={K.eksikOzeti} className={stiller.kutu}>
            <UyariKutusu baslik={t('yonetim-turler:yeniTur.eksikBaslik')}>
              {t('yonetim-turler:yeniTur.eksikMetin', { sayi: model.hataSayisi })}
            </UyariKutusu>
          </div>
        ) : null}

        <section className={stiller.bolum} aria-labelledby={kimlik('temel')}>
          <h2 id={kimlik('temel')} className={stiller.bolumBasligi}>
            {bolumBasligi(1, t('yonetim-turler:yeniTur.bolum.temel'))}
          </h2>
          <div className={stiller.alan}>
            <label htmlFor={K.ad} className={stiller.etiket}>
              {t('yonetim-turler:yeniTur.adEtiketi')}
            </label>
            <p id={kimlik('ad-yardim')} className={stiller.yardim}>
              {t('yonetim-turler:yeniTur.adYardim')}
            </p>
            <Input
              id={K.ad}
              value={degerler.ad}
              maxLength={AD_EN_COK}
              autoComplete="off"
              aria-required="true"
              aria-invalid={hatalar.ad ? true : undefined}
              aria-describedby={[kimlik('ad-yardim'), hatalar.ad ? kimlik('ad-hata') : '']
                .filter(Boolean)
                .join(' ')}
              onChange={(e) => model.adDegistir(e.target.value)}
            />
            {hatalar.ad ? (
              <p id={kimlik('ad-hata')} className={stiller.hata}>
                {hatalar.ad}
              </p>
            ) : null}
          </div>
          <div className={stiller.alan}>
            <label htmlFor={K.aciklama} className={stiller.etiket}>
              {t('yonetim-turler:yeniTur.aciklamaEtiketi')}
            </label>
            <p id={kimlik('aciklama-yardim')} className={stiller.yardim}>
              {t('yonetim-turler:yeniTur.aciklamaYardim')}
            </p>
            <Input.TextArea
              id={K.aciklama}
              value={degerler.aciklama}
              maxLength={ACIKLAMA_EN_COK}
              autoSize={{ minRows: 3, maxRows: 8 }}
              aria-invalid={hatalar.aciklama ? true : undefined}
              aria-describedby={[
                kimlik('aciklama-yardim'),
                hatalar.aciklama ? kimlik('aciklama-hata') : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onChange={(e) => model.aciklamaDegistir(e.target.value)}
            />
            {hatalar.aciklama ? (
              <p id={kimlik('aciklama-hata')} className={stiller.hata}>
                {hatalar.aciklama}
              </p>
            ) : null}
          </div>
        </section>

        <section className={stiller.bolum} aria-labelledby={kimlik('katki')}>
          <h2 id={kimlik('katki')} className={stiller.bolumBasligi}>
            {bolumBasligi(2, t('yonetim-turler:yeniTur.bolum.katkilar'))}
          </h2>
          <p id={kimlik('katki-yardim')} className={stiller.yardim}>
            {t('yonetim-turler:yeniTur.katkiAciklama')}
          </p>
          <div
            role="group"
            aria-labelledby={kimlik('katki')}
            aria-describedby={[kimlik('katki-yardim'), hatalar.katkilar ? kimlik('katki-hata') : '']
              .filter(Boolean)
              .join(' ')}
            className={stiller.secimler}
          >
            {katkilar.map((k) => (
              <Checkbox
                key={k.deger}
                id={k.deger === 'tanistir' ? K.katkilar : `yeni-tur-katki-${k.deger}`}
                checked={degerler.katkilar.includes(k.deger)}
                onChange={(e) => katkiDegisti(k.deger, e.target.checked)}
                className={stiller.secim}
              >
                <span className={stiller.secimAdi}>{k.ad}</span>
                <span className={stiller.secimAciklamasi}>{k.aciklama}</span>
              </Checkbox>
            ))}
          </div>
          {hatalar.katkilar ? (
            <p id={kimlik('katki-hata')} className={stiller.hata}>
              {hatalar.katkilar}
            </p>
          ) : null}
        </section>

        <section className={stiller.bolum} aria-labelledby={kimlik('odeme')}>
          <h2 id={kimlik('odeme')} className={stiller.bolumBasligi}>
            {bolumBasligi(3, t('yonetim-turler:yeniTur.bolum.odeme'))}
          </h2>
          <p id={kimlik('odeme-yardim')} className={stiller.yardim}>
            {t('yonetim-turler:yeniTur.odemeAciklama')}
          </p>
          <Radio.Group
            value={degerler.odemeBicimi}
            onChange={(e) => model.odemeBicimiDegistir(e.target.value as OdemeBicimi)}
            aria-labelledby={kimlik('odeme')}
            aria-describedby={kimlik('odeme-yardim')}
            className={stiller.secimler}
          >
            {odemeler.map((o) => (
              <Radio key={o.deger} value={o.deger} className={stiller.secim}>
                <span className={stiller.secimAdi}>{o.ad}</span>
                <span className={stiller.secimAciklamasi}>{o.aciklama}</span>
              </Radio>
            ))}
          </Radio.Group>
        </section>

        <section className={stiller.bolum} aria-labelledby={kimlik('vergi')}>
          <h2 id={kimlik('vergi')} className={stiller.bolumBasligi}>
            {bolumBasligi(4, t('yonetim-turler:yeniTur.bolum.vergi'))}
          </h2>
          <p id={kimlik('vergi-yardim')} className={stiller.yardim}>
            {t('yonetim-turler:yeniTur.vergiAciklama')}
          </p>
          <MarkaliSecim
            etiket={t('yonetim-turler:yeniTur.vergiEtiketi')}
            id={K.vergiProfili}
            value={degerler.vergiProfili}
            placeholder={t('yonetim-turler:yeniTur.vergiYerTutucu')}
            loading={model.vergiYukleniyor}
            options={model.vergiProfilleri.map(({ value, label }) => ({ value, label }))}
            aria-required="true"
            aria-invalid={hatalar.vergiProfili ? true : undefined}
            aria-describedby={[
              kimlik('vergi-yardim'),
              model.seciliVergiAciklamasi ? kimlik('vergi-secili') : '',
              hatalar.vergiProfili ? kimlik('vergi-hata') : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onChange={(deger) => model.vergiProfiliDegistir(deger)}
          />
          {model.seciliVergiAciklamasi ? (
            <p id={kimlik('vergi-secili')} className={stiller.secimBilgisi}>
              {model.seciliVergiAciklamasi}
            </p>
          ) : null}
          {hatalar.vergiProfili ? (
            <p id={kimlik('vergi-hata')} className={stiller.hata}>
              {hatalar.vergiProfili}
            </p>
          ) : null}
        </section>

        <section className={stiller.bolum} aria-labelledby={kimlik('gorunurluk')}>
          <h2 id={kimlik('gorunurluk')} className={stiller.bolumBasligi}>
            {bolumBasligi(5, t('yonetim-turler:yeniTur.bolum.gorunurluk'))}
          </h2>
          <p className={stiller.yardim}>{t('yonetim-turler:yeniTur.gorunurlukAciklama')}</p>
          <p className={stiller.yardim}>{t('yonetim-turler:yeniTur.gorunurlukSunucu')}</p>
          <div className={stiller.alan}>
            <label htmlFor={K.altSeviye} className={stiller.etiket}>
              {t('yonetim-turler:yeniTur.altSeviyeEtiketi')}
            </label>
            <p id={kimlik('seviye-yardim')} className={stiller.yardim}>
              {t('yonetim-turler:yeniTur.altSeviyeYardim')}
            </p>
            <InputNumber
              id={K.altSeviye}
              min={0}
              max={ALT_SEVIYE_EN_COK}
              precision={0}
              inputMode="numeric"
              value={degerler.altSeviye}
              className={stiller.sayi}
              aria-invalid={hatalar.altSeviye ? true : undefined}
              aria-describedby={[
                kimlik('seviye-yardim'),
                hatalar.altSeviye ? kimlik('seviye-hata') : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onChange={(deger) =>
                model.altSeviyeDegistir(typeof deger === 'number' ? deger : null)
              }
            />
            {hatalar.altSeviye ? (
              <p id={kimlik('seviye-hata')} className={stiller.hata}>
                {hatalar.altSeviye}
              </p>
            ) : null}
          </div>
          <div className={stiller.anahtarlar}>
            {anahtarlar.map((a) => (
              <label key={a.ad} className={stiller.anahtar}>
                <Switch
                  checked={a.deger}
                  aria-labelledby={kimlik(`${a.ad}-etiket`)}
                  onChange={(secili) => a.degistir(secili)}
                />
                <span id={kimlik(`${a.ad}-etiket`)}>{a.etiket}</span>
              </label>
            ))}
          </div>
        </section>

        <section className={stiller.bolum} aria-labelledby={kimlik('alanlar')}>
          <h2 id={kimlik('alanlar')} className={stiller.bolumBasligi}>
            {bolumBasligi(6, t('yonetim-turler:yeniTur.bolum.alanlar'))}
          </h2>
          <AlanKurucu
            alanlar={degerler.alanlar}
            hatalar={hatalar.alanlar}
            alanEkle={model.alanEkle}
            alanSil={model.alanSil}
            alanTasi={model.alanTasi}
            alanGuncelle={model.alanGuncelle}
            secenekEkle={model.secenekEkle}
            secenekSil={model.secenekSil}
            secenekGuncelle={model.secenekGuncelle}
          />

          <div className={stiller.onizleme}>
            <h3 id={kimlik('onizleme')} className={stiller.altBaslik}>
              {t('yonetim-turler:yeniTur.onizlemeBasligi')}
            </h3>
            {model.onizleme.length === 0 ? (
              <p className={stiller.yardim}>{t('yonetim-turler:yeniTur.onizlemeBos')}</p>
            ) : (
              <>
                <p className={stiller.yardim}>{t('yonetim-turler:yeniTur.onizlemeAciklama')}</p>
                <ol className={stiller.onizlemeListesi} aria-labelledby={kimlik('onizleme')}>
                  {model.onizleme.map((cumle, yer) => (
                    <li key={degerler.alanlar[yer]?.kimlik ?? yer}>{cumle}</li>
                  ))}
                </ol>
              </>
            )}
            <details className={stiller.sema}>
              <summary className={stiller.semaOzeti}>
                {t('yonetim-turler:yeniTur.semaGorun')}
              </summary>
              <p className={stiller.yardim}>{t('yonetim-turler:yeniTur.semaAciklama')}</p>
              <pre
                className={stiller.semaMetni}
                tabIndex={0}
                aria-label={t('yonetim-turler:yeniTur.semaGorun')}
              >
                {JSON.stringify(model.sema, null, 2)}
              </pre>
            </details>
          </div>
        </section>
      </form>
    </Drawer>
  );
}
