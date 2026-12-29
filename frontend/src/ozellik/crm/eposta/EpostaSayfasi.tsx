import { useParams } from '@tanstack/react-router';
import { Checkbox, Input } from 'antd';
import type { TFunction } from 'i18next';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { EyeIcon, PencilSimpleIcon } from '@/tasarim/simge';
import { BelgeOnizleme } from '../ortak/BelgeOnizleme';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitSayfasi, KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { Bolum } from '../ortak/parcalar';
import { useFirsatIzinleri, useIzinler, type IzinModeli } from '../ortak/useIzinler';
import eposta from './eposta.module.css';
import { CcVeBcc, DosyaSecimi } from './EpostaKopyalari';
import { EpostaCercevesi } from './EpostaCercevesi';
import { GonderimCubugu } from './GonderimCubugu';
import { RandevuEki } from './RandevuEki';
import { metinAdi } from './metinDuzenleme';
import { TamEkranOnizleme } from './TamEkranOnizleme';
import { KISA_METIN, useEpostaSayfasi, type EpostaGonderimModeli } from './useEpostaGonderimi';

type Model = EpostaGonderimModeli;

/** Geri bağlantısının yazısı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function geriMetni(t: TFunction, tur: ReturnType<typeof useEpostaSayfasi>['geriTuru']): string {
  switch (tur) {
    case 'aday':
      return t('crm:geri.aday');
    case 'teklif':
      return t('crm:geri.teklif');
    case 'firsat':
      return t('crm:geri.firsat');
  }
}

/** Metnin ekran okuyucudaki adı. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
function metinEtiketi(t: TFunction, anahtar: string): string {
  if (anahtar.startsWith('imza:')) {
    switch (metinAdi(anahtar)) {
      case 'ad':
        return t('crm:eposta.metin.imzaAd');
      case 'unvan':
        return t('crm:eposta.metin.imzaUnvan');
      case 'telefon':
        return t('crm:eposta.metin.imzaTelefon');
      default:
        return t('crm:eposta.metin.imzaEposta');
    }
  }
  switch (metinAdi(anahtar)) {
    case 'slogan':
      return t('crm:eposta.metin.slogan');
    case 'selam':
      return t('crm:eposta.metin.selam');
    case 'giris':
      return t('crm:eposta.metin.giris');
    case 'kapanis':
      return t('crm:eposta.metin.kapanis');
    case 'baslik':
      return t('crm:eposta.metin.baslik');
    case 'dugme':
      return t('crm:eposta.metin.dugme');
    case 'ikinci-baglanti':
      return t('crm:eposta.metin.baglanti');
    case 'ad':
      return t('crm:eposta.metin.ad');
    default:
      return t('crm:eposta.metin.metin');
  }
}

/** Otomatik kaydın durumu. Kullanıcı kaydet düğmesi aramaz, sonucu burada okur. */
function KayitBilgisi({ model }: { model: Model }) {
  const { t } = useTranslation();
  const { durum, hata, yenidenDene } = model.kayit;
  if (durum === 'hata') {
    return (
      <UyariKutusu baslik={t('crm:eposta.kayit.hata')}>
        <p className={stiller.cumle}>{hata}</p>
        <IkincilDugme onClick={yenidenDene}>{t('crm:eposta.kayit.yenidenDene')}</IkincilDugme>
      </UyariKutusu>
    );
  }
  return (
    <p className={stiller.ikincilCumle} role="status">
      {durum === 'kaydediliyor' ? t('crm:eposta.kayit.kaydediliyor') : null}
      {durum === 'kaydedildi' ? t('crm:eposta.kayit.kaydedildi') : null}
      {durum === 'bos' ? t('crm:eposta.kayit.bos') : null}
    </p>
  );
}

function KonuSatiri({ model }: { model: Model }) {
  const { t } = useTranslation();
  const kimlik = useId();
  // Kutu boşaltılınca hazır konu geri gelir. Yine de kullanıcı yazarken kutu boş kalabilir.
  const [yazilan, setYazilan] = useState<string | null>(null);
  return (
    <div className={eposta.konu}>
      <label htmlFor={kimlik} className={eposta.konuEtiketi}>
        {t('crm:eposta.konuEtiketi')}
      </label>
      <Input
        id={kimlik}
        value={yazilan ?? model.konu}
        maxLength={120}
        onChange={(olay) => {
          setYazilan(olay.target.value);
          model.metinYaz(model.konuAnahtari, olay.target.value);
        }}
        readOnly={model.bekliyor}
        onBlur={() => setYazilan(null)}
      />
    </div>
  );
}

/** Kısa e-postanın düz metni. İmzayı backend ekler. */
function KisaMetin({ model }: { model: Model }) {
  const { t } = useTranslation();
  const kimlik = useId();
  // Sondaki boşluk ve yeni satır kullanıcı yazarken kaybolmasın diye yazılan hâl burada durur.
  const [yazilan, setYazilan] = useState<string | null>(null);
  return (
    <div className={eposta.konu}>
      <label htmlFor={kimlik} className={eposta.konuEtiketi}>
        {t('crm:eposta.kisa.metinEtiketi')}
      </label>
      <Input.TextArea
        id={kimlik}
        value={yazilan ?? model.kisaMetin}
        maxLength={4000}
        autoSize={{ minRows: 8, maxRows: 24 }}
        onChange={(olay) => {
          setYazilan(olay.target.value);
          model.metinYaz(KISA_METIN, olay.target.value);
        }}
        readOnly={model.bekliyor}
        onBlur={() => setYazilan(null)}
      />
    </div>
  );
}

/**
 * İmza değişikliğinin nerede görüneceği. İmza bütün e-postalarda ortaktır.
 * Kullanıcı isterse değişikliği yalnız bu e-postada tutar. Kayda yazamayan kullanıcının taslağı yoktur.
 */
function ImzaKapsami({ model, yazabilir }: { model: Model; yazabilir: boolean }) {
  const { t } = useTranslation();
  const cumle = useId();
  return (
    <div className={stiller.cumleler} data-parca="imza-kapsami">
      <p id={cumle} className={stiller.cumle}>
        {model.imzaBuEpostada
          ? t('crm:eposta.imzaKapsami.buEposta')
          : t('crm:eposta.imzaKapsami.hepsi')}
      </p>
      {yazabilir && model.ozelImzaOlur ? (
        <Checkbox
          className={stiller.gorevKutusu}
          checked={model.imzaBuEpostada}
          disabled={model.bekliyor}
          aria-describedby={cumle}
          onChange={(olay) => model.imzaKapsamiSec(olay.target.checked)}
        >
          {t('crm:eposta.imzaKapsami.sec')}
        </Checkbox>
      ) : null}
    </div>
  );
}

/** E-postanın kendisi: düzenleme, önizleme, tam ekran ve seçenekler. */
function Sablon({ model, yazabilir }: { model: Model; yazabilir: boolean }) {
  const { t } = useTranslation();
  const [secilenKip, setKip] = useState<'duzenleme' | 'onizleme' | null>(null);
  const [tamEkran, setTamEkran] = useState(false);
  const [secenekler, setSecenekler] = useState(false);
  const onizleme = model.onizleme;
  if (!onizleme) return null;
  const kisaMi = model.hedef?.tur === 'kisa';
  let yardim = yazabilir ? t('crm:eposta.kip.yardim') : t('crm:eposta.kip.imzaYardimi');
  if (kisaMi) yardim = t('crm:eposta.kisa.yardim');
  // İmza kayda değil kullanıcıya aittir. Kayda yazamayan kullanıcı da kendi imzasını değiştirir.
  // Hazır Frappe CRM sitesinde imza tablosu yoktur. O kipte imza değişmez.
  const degisir = (yazabilir || !CRM_KIPI) && !model.kilitli;
  const kip = secilenKip ?? (yazabilir ? 'duzenleme' : 'onizleme');
  const duzenleniyor = degisir && kip === 'duzenleme';
  return (
    <Bolum baslik={t('crm:eposta.sablonBasligi')}>
      <div className={eposta.araclar}>
        {degisir ? (
          <SekmeGrubu
            aria-label={t('crm:eposta.kip.etiket')}
            value={kip}
            onChange={setKip}
            options={[
              {
                value: 'duzenleme',
                label: t('crm:eposta.kip.duzenleme'),
                icon: <PencilSimpleIcon weight="bold" className={eposta.kipSimgesi} aria-hidden />,
              },
              {
                value: 'onizleme',
                label: t('crm:eposta.kip.onizleme'),
                icon: <EyeIcon weight="bold" className={eposta.kipSimgesi} aria-hidden />,
              },
            ]}
          />
        ) : null}
        <IkincilDugme onClick={() => setTamEkran(true)}>{t('crm:eposta.tamEkran.ac')}</IkincilDugme>
        {yazabilir && degisir && model.secenekVar ? (
          <IkincilDugme disabled={model.bekliyor} onClick={() => setSecenekler(true)}>
            {t('crm:eposta.secenekler.ac')}
          </IkincilDugme>
        ) : null}
      </div>
      {duzenleniyor ? (
        <>
          <p className={stiller.cumle}>{yardim}</p>
          {kisaMi || CRM_KIPI ? null : <ImzaKapsami model={model} yazabilir={yazabilir} />}
          <KayitBilgisi model={model} />
        </>
      ) : null}
      {duzenleniyor && yazabilir ? (
        <KonuSatiri model={model} />
      ) : (
        <p className={stiller.cumle}>{t('crm:eposta.konu', { konu: model.konu })}</p>
      )}
      {kisaMi && duzenleniyor ? <KisaMetin model={model} /> : null}
      <div className={eposta.kagit} hidden={kisaMi && duzenleniyor}>
        {/* Düzenlenen belge önizlemede gizlenir, silinmez. Kaydedilemeyen yazı böylece kaybolmaz. */}
        {degisir && !kisaMi ? (
          <div hidden={!duzenleniyor}>
            <EpostaCercevesi
              html={onizleme.duzenleme_html}
              guncel={model.onizlemeGuncel}
              surum={model.belgeSurumu}
              kilitli={model.bekliyor}
              etiket={t('crm:eposta.duzenlemeCercevesi')}
              duzenleyici={{
                yaz: model.metinYaz,
                adVer: (anahtar) => metinEtiketi(t, anahtar),
                acikMi: (anahtar) => (anahtar.startsWith('imza:') ? !CRM_KIPI : yazabilir),
              }}
            />
          </div>
        ) : null}
        {duzenleniyor ? null : (
          <EpostaCercevesi
            html={onizleme.html}
            guncel={model.onizlemeGuncel}
            etiket={t('crm:eposta.onizlemeCercevesi')}
          />
        )}
      </div>
      {duzenleniyor && !kisaMi && (model.metinDegisti || model.geriGetirilebilir) ? (
        <EylemSatiri>
          {model.geriGetirilebilir ? (
            <IkincilDugme disabled={model.bekliyor} onClick={model.metinleriGeriGetir}>
              {t('crm:eposta.metniGeriGetir')}
            </IkincilDugme>
          ) : (
            <IkincilDugme disabled={model.bekliyor} onClick={model.hazirMetneDon}>
              {t('crm:eposta.hazirMetneDon')}
            </IkincilDugme>
          )}
        </EylemSatiri>
      ) : null}
      <TamEkranOnizleme
        acik={tamEkran}
        kapat={() => setTamEkran(false)}
        html={onizleme.html}
        konu={model.konu}
      />
      <FormCekmecesi
        acik={secenekler}
        kapat={() => setSecenekler(false)}
        baslik={t('crm:eposta.secenekler.baslik')}
        aciklama={t('crm:eposta.secenekler.aciklama')}
        form="eposta"
        baslangic={model.secenekler}
        gonderEtiketi={t('crm:eposta.secenekler.uygula')}
        gonder={model.secenekYaz}
      />
    </Bolum>
  );
}

function Alici({ model, yazabilir }: { model: Model; yazabilir: boolean }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:eposta.aliciBasligi')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{model.aliciCumlesi}</p>
        <p className={stiller.ikincilCumle}>{model.gonderenCumlesi}</p>
        <p className={stiller.ikincilCumle}>{model.yanitCumlesi}</p>
      </div>
      {/* Hazır Frappe CRM sitesinde abonelik denetimimiz yoktur. O kipte CC ve BCC açılmaz. */}
      {yazabilir && !CRM_KIPI ? <CcVeBcc model={model} /> : null}
    </Bolum>
  );
}

function Ekler({
  model,
  onizleme,
  yazabilir,
}: {
  model: Model;
  onizleme: NonNullable<Model['onizleme']>;
  yazabilir: boolean;
}) {
  const { t } = useTranslation();
  const secilebilir = yazabilir && !CRM_KIPI && !model.kilitli;
  // Dosya seçilirken seçilen dosyalar kutulardan okunur. Listede yalnız teklif belgesi kalır.
  const satirlar = secilebilir
    ? onizleme.ekler.slice(0, onizleme.belge_html ? 1 : 0)
    : onizleme.ekler;
  if (satirlar.length === 0 && !secilebilir) return null;
  return (
    <Bolum baslik={t('crm:eposta.eklerBasligi')}>
      {/* Önizleme bağlantı oluşturmaz. Bağlantının ne zaman oluşacağını sunucu söyler. */}
      {onizleme.baglanti_notu ? <p className={stiller.cumle}>{onizleme.baglanti_notu}</p> : null}
      {satirlar.length > 0 ? (
        <ul className={stiller.cumleler} aria-label={t('crm:eposta.eklerBasligi')}>
          {satirlar.map((ek, sira) => (
            <li key={`${sira}-${ek.ad}`} className={stiller.cumle}>
              <strong>{ek.ad}</strong>
              <br />
              {ek.aciklama}
            </li>
          ))}
        </ul>
      ) : null}
      {secilebilir && model.hedef ? (
        <DosyaSecimi
          model={model}
          kayitTuru={model.hedef.kayitTuru}
          kayitKodu={model.hedef.kayitKodu}
        />
      ) : null}
      {onizleme.belge_html ? (
        <>
          <h3 className={stiller.kartAdi}>{t('crm:eposta.belgeBasligi')}</h3>
          <BelgeOnizleme html={onizleme.belge_html} etiket={t('crm:eposta.belgeCercevesi')} />
          <p className={stiller.ikincilCumle}>{t('crm:eposta.onizlemeIpucu')}</p>
          <p className={stiller.ikincilCumle}>{t('crm:eposta.belgeAciklama')}</p>
        </>
      ) : null}
    </Bolum>
  );
}

/** Bir e-postanın bütün bölümleri. Üç e-posta türü de aynı bölümleri kullanır. */
function Icerik({
  model,
  izin,
  yeniEposta,
}: {
  model: Model;
  izin: IzinModeli;
  yeniEposta: () => void;
}) {
  if (!model.onizleme) {
    return model.onizlemeHatasi ? <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu> : null;
  }
  return (
    <>
      <Alici model={model} yazabilir={izin.yazabilir} />
      <Sablon model={model} yazabilir={izin.yazabilir} />
      {izin.yazabilir && !CRM_KIPI && model.hedef?.kayitTuru === 'aday' ? (
        <RandevuEki adayKodu={model.hedef.kayitKodu} model={model} />
      ) : null}
      <Ekler model={model} onizleme={model.onizleme} yazabilir={izin.yazabilir} />
      {izin.yazabilir ? <GonderimCubugu model={model} yeniEposta={yeniEposta} /> : null}
    </>
  );
}

function Govde({
  adresKimligi,
  kod,
  yeniEposta,
}: {
  adresKimligi: string;
  kod: string;
  yeniEposta: () => void;
}) {
  const { t } = useTranslation();
  const { model, kisa, kisaVar, kisayiAc, geriAdresi, geriTuru } = useEpostaSayfasi(
    adresKimligi,
    kod,
  );
  const kayitIzni = useIzinler();
  const firsatIzni = useFirsatIzinleri();
  // Teklifi göndermek teklifin durumunu değiştirir. Bu yüzden teklif izni gerekir.
  const izin = adresKimligi === 'crm-eposta-teklif' ? firsatIzni : kayitIzni;
  const [tur, setTur] = useState<'sablon' | 'kisa'>('sablon');
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: geriAdresi, metin: geriMetni(t, geriTuru) }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {/* E-posta göndermek kayda yazmaktır. Yazamayan kullanıcı yalnız önizlemeyi görür. */}
      <IzinBilgisi izin={izin} />
      {kisaVar && izin.yazabilir ? (
        <SekmeGrubu
          aria-label={t('crm:eposta.tur.etiket')}
          value={tur}
          disabled={model.bekliyor || kisa.bekliyor}
          onChange={(yeni) => {
            if (yeni === 'kisa') kisayiAc();
            setTur(yeni);
          }}
          options={[
            { value: 'sablon', label: t('crm:eposta.tur.sablon') },
            { value: 'kisa', label: t('crm:eposta.tur.kisa') },
          ]}
        />
      ) : null}
      {tur === 'kisa' ? (
        <KayitSayfasiGovdesi
          key="kisa"
          durum={kisa.durum}
          hataMesaji={kisa.hataMesaji}
          tekrarDene={kisa.tekrarDene}
        >
          <Icerik model={kisa} izin={izin} yeniEposta={yeniEposta} />
        </KayitSayfasiGovdesi>
      ) : (
        <Icerik key="sablon" model={model} izin={izin} yeniEposta={yeniEposta} />
      )}
    </KayitSayfasi>
  );
}

/**
 * E-posta gönderim sayfası. Üç adreste açılır: adayın, fırsatın ve teklifin e-postası.
 * Kullanıcı alıcıyı ve e-postayı görür. İsterse metni e-postanın üstünde değiştirir. Sonra tek düğmeyle gönderir.
 * Aday ve fırsat sayfasında kullanıcı şablon yerine kısa bir e-posta da yazabilir.
 */
export default function EpostaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.adayKodu ?? parametreler.firsatKodu ?? parametreler.teklifKodu ?? '';
  // Gönderilen e-postanın ekranı kilitlidir. Yeni e-posta için sayfa baştan kurulur.
  const [sira, setSira] = useState(0);
  return (
    <Govde
      key={`${adresKimligi}-${kod}-${sira}`}
      adresKimligi={adresKimligi}
      kod={kod}
      yeniEposta={() => {
        setSira((n) => n + 1);
        window.scrollTo({ top: 0 });
      }}
    />
  );
}
