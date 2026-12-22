import { useParams } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { jsonSemaMi, SemaForm } from '@/katalog/semaForm';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { Bolum } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import { useFormSemasiSorgusu } from '../sorgular';
import { useEpostaSayfasi } from './useEpostaGonderimi';

type Model = ReturnType<typeof useEpostaSayfasi>;

/** Geri bağlantısının yazısı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function geriMetni(t: TFunction, tur: Model['geriTuru']): string {
  switch (tur) {
    case 'aday':
      return t('crm:geri.aday');
    case 'teklif':
      return t('crm:geri.teklif');
    case 'firsat':
      return t('crm:geri.firsat');
  }
}

/** A4 sayfanın 96 dpi genişliği ve yüksekliği. Belge bu ölçüyle çizilir, ekrana göre küçültülür. */
const SAYFA_GENISLIGI = 794;
const SAYFA_YUKSEKLIGI = 1123;

/**
 * Teklif belgesinin önizlemesi. Belge A4 genişliğinde çizilir ve kutuya sığacak kadar küçültülür.
 * Böylece telefonda da sayfanın tamamı görünür. Çerçevenin içi tıklanmaz.
 */
function BelgeOnizleme({ html, etiket }: { html: string; etiket: string }) {
  const kutu = useRef<HTMLDivElement>(null);
  const [olcek, setOlcek] = useState(1);
  useEffect(() => {
    const oge = kutu.current;
    if (!oge) return undefined;
    const gozlemci = new ResizeObserver(([kayit]) => {
      if (kayit) setOlcek(Math.min(1, kayit.contentRect.width / SAYFA_GENISLIGI));
    });
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }, []);
  const sayfaSayisi = Math.max(1, html.split('data-sayfa=').length - 1);
  const olculer = {
    '--crm-belge-olcek': olcek,
    '--crm-belge-yukseklik': `${sayfaSayisi * SAYFA_YUKSEKLIGI}px`,
  } as CSSProperties;
  return (
    <div
      ref={kutu}
      className={stiller.epostaKutusu}
      role="region"
      aria-label={etiket}
      tabIndex={0}
      style={olculer}
    >
      <div className={stiller.belgeAlani}>
        <iframe
          title={etiket}
          sandbox=""
          srcDoc={html}
          tabIndex={-1}
          className={stiller.belgeCercevesi}
        />
      </div>
    </div>
  );
}

function Onizleme({ model }: { model: Model }) {
  const { t } = useTranslation();
  const [imzaAcik, setImzaAcik] = useState(false);
  const onizleme = model.onizleme;
  if (!onizleme) return null;
  return (
    <>
      <Bolum baslik={t('crm:eposta.aliciBasligi')}>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{model.aliciCumlesi}</p>
          <p className={stiller.ikincilCumle}>{model.gonderenCumlesi}</p>
          <p className={stiller.ikincilCumle}>{model.yanitCumlesi}</p>
        </div>
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={() => setImzaAcik(true)}>
            {t('crm:eposta.imza.duzenle')}
          </IkincilDugme>
        </div>
        <IslemDurumu sonuc={model.imza.sonuc} hata={null} />
        <FormCekmecesi
          acik={imzaAcik}
          kapat={() => setImzaAcik(false)}
          baslik={t('crm:eposta.imza.baslik')}
          aciklama={t('crm:eposta.imza.aciklama')}
          form="eposta-imza"
          baslangic={model.imza.baslangic}
          gonderEtiketi={t('crm:eposta.imza.kaydet')}
          gonder={model.imza.kaydet}
        />
      </Bolum>

      <Bolum baslik={t('crm:eposta.onizlemeBasligi')}>
        <p className={stiller.cumle}>{t('crm:eposta.konu', { konu: onizleme.konu })}</p>
        <div
          className={stiller.epostaKutusu}
          role="region"
          aria-label={t('crm:eposta.onizlemeCercevesi')}
          tabIndex={0}
        >
          {/* Boş `sandbox` çerçevede betik çalıştırmaz ve form göndermez. */}
          <iframe
            title={t('crm:eposta.onizlemeCercevesi')}
            sandbox=""
            srcDoc={onizleme.html}
            tabIndex={-1}
            className={stiller.epostaCercevesi}
          />
        </div>
        {/* Kutu kendi içinde kayar. Metin kutunun kenarında kesilir, bu yüzden ipucu yazılır. */}
        <p className={stiller.ikincilCumle}>{t('crm:eposta.onizlemeIpucu')}</p>
      </Bolum>

      {onizleme.ekler.length > 0 ? (
        <Bolum baslik={t('crm:eposta.eklerBasligi')}>
          <ul className={stiller.cumleler} aria-label={t('crm:eposta.eklerBasligi')}>
            {onizleme.ekler.map((ek) => (
              <li key={ek.ad} className={stiller.cumle}>
                <strong>{ek.ad}</strong>
                <br />
                {ek.aciklama}
              </li>
            ))}
          </ul>
          {onizleme.belge_html ? (
            <>
              <h3 className={stiller.kartAdi}>{t('crm:eposta.belgeBasligi')}</h3>
              <BelgeOnizleme html={onizleme.belge_html} etiket={t('crm:eposta.belgeCercevesi')} />
              <p className={stiller.ikincilCumle}>{t('crm:eposta.onizlemeIpucu')}</p>
              <p className={stiller.ikincilCumle}>{t('crm:eposta.belgeAciklama')}</p>
            </>
          ) : null}
        </Bolum>
      ) : null}
    </>
  );
}

function GonderimFormu({ model }: { model: Model }) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu(model.form);
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  if (sorgu.isPending) return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  if (!sema) {
    return (
      <HataDurumu baslik={t('crm:islem.semaHatasi')} tekrarDene={() => void sorgu.refetch()} />
    );
  }
  return (
    <Bolum baslik={t('crm:eposta.metinBasligi')}>
      <p className={stiller.ikincilCumle}>{t('crm:eposta.metinAciklama')}</p>
      <section className={stiller.yuzey} aria-label={t('crm:eposta.metinBasligi')}>
        {/* Gönder düğmesi sayfanın tek ana düğmesidir. Kullanıcı önce önizlemeyi görür. */}
        <SemaForm
          sema={sema}
          baslangic={model.baslangic}
          onDegis={model.degis}
          onGonder={() => void model.gonder()}
          gonderEtiketi={t('crm:eposta.gonder')}
          devreDisi={model.bekliyor || model.gonderildi || !model.hazir || model.onizleme === null}
          formKimligi="crm-eposta"
        />
      </section>
      {model.onizleme && model.onizlemeHatasi ? (
        <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu>
      ) : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.gonderildi ? <BilgiKutusu>{t('crm:eposta.gonderildi')}</BilgiKutusu> : null}
    </Bolum>
  );
}

function Govde({ adresKimligi, kod }: { adresKimligi: string; kod: string }) {
  const { t } = useTranslation();
  const model = useEpostaSayfasi(adresKimligi, kod);
  const izin = useIzinler();
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: model.geriAdresi, metin: geriMetni(t, model.geriTuru) }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.hazir ? null : (
        <UyariKutusu baslik={t('crm:eposta.hazirDegil')}>{model.hazirCumlesi}</UyariKutusu>
      )}
      {!model.onizleme && model.onizlemeHatasi ? (
        <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu>
      ) : null}
      {/* E-posta göndermek kayda yazmaktır. Yazamayan kullanıcı önizlemeyi görür, formu görmez. */}
      <IzinBilgisi izin={izin} />
      <Onizleme model={model} />
      {model.onizleme && izin.yazabilir ? <GonderimFormu model={model} /> : null}
    </KayitSayfasi>
  );
}

/**
 * E-posta gönderim sayfası. Üç adreste açılır: adayın, fırsatın ve teklifin e-postası.
 * Kullanıcı önce alıcıyı ve önizlemeyi görür. İsterse metni değiştirir. Sonra tek düğmeyle gönderir.
 */
export default function EpostaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.adayKodu ?? parametreler.firsatKodu ?? parametreler.teklifKodu ?? '';
  return <Govde key={`${adresKimligi}-${kod}`} adresKimligi={adresKimligi} kod={kod} />;
}
