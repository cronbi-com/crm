import { useParams } from '@tanstack/react-router';
import { Input } from 'antd';
import type { TFunction } from 'i18next';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { EyeIcon, PencilSimpleIcon } from '@/tasarim/simge';
import { BelgeOnizleme } from '../ortak/BelgeOnizleme';
import stiller from '../ortak/crm.module.css';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { Bolum } from '../ortak/parcalar';
import { useIzinler } from '../ortak/useIzinler';
import eposta from './eposta.module.css';
import { EpostaCercevesi } from './EpostaCercevesi';
import { metinAdi } from './metinDuzenleme';
import { TamEkranOnizleme } from './TamEkranOnizleme';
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

/** E-postanın kendisi: düzenleme, önizleme, tam ekran ve seçenekler. */
function Sablon({ model, yazabilir }: { model: Model; yazabilir: boolean }) {
  const { t } = useTranslation();
  const [secilenKip, setKip] = useState<'duzenleme' | 'onizleme' | null>(null);
  const [tamEkran, setTamEkran] = useState(false);
  const [secenekler, setSecenekler] = useState(false);
  const onizleme = model.onizleme;
  if (!onizleme) return null;
  // İmza kayda değil kullanıcıya aittir. Kayda yazamayan kullanıcı da kendi imzasını değiştirir.
  // Hazır Frappe CRM sitesinde imza tablosu yoktur. O kipte imza değişmez.
  const degisir = (yazabilir || !CRM_KIPI) && !model.gonderildi;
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
          <p className={stiller.cumle}>
            {yazabilir ? t('crm:eposta.kip.yardim') : t('crm:eposta.kip.imzaYardimi')}
          </p>
          <KayitBilgisi model={model} />
        </>
      ) : null}
      {duzenleniyor && yazabilir ? (
        <KonuSatiri model={model} />
      ) : (
        <p className={stiller.cumle}>{t('crm:eposta.konu', { konu: model.konu })}</p>
      )}
      <div className={eposta.kagit}>
        {/* Düzenlenen belge önizlemede gizlenir, silinmez. Kaydedilemeyen yazı böylece kaybolmaz. */}
        {degisir ? (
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
      {duzenleniyor && (model.metinDegisti || model.geriGetirilebilir) ? (
        <div className={stiller.eylemler}>
          {model.geriGetirilebilir ? (
            <IkincilDugme disabled={model.bekliyor} onClick={model.metinleriGeriGetir}>
              {t('crm:eposta.metniGeriGetir')}
            </IkincilDugme>
          ) : (
            <IkincilDugme disabled={model.bekliyor} onClick={model.hazirMetneDon}>
              {t('crm:eposta.hazirMetneDon')}
            </IkincilDugme>
          )}
        </div>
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

function Alici({ model }: { model: Model }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:eposta.aliciBasligi')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{model.aliciCumlesi}</p>
        <p className={stiller.ikincilCumle}>{model.gonderenCumlesi}</p>
        <p className={stiller.ikincilCumle}>{model.yanitCumlesi}</p>
      </div>
    </Bolum>
  );
}

function Ekler({ onizleme }: { onizleme: NonNullable<Model['onizleme']> }) {
  const { t } = useTranslation();
  if (onizleme.ekler.length === 0) return null;
  return (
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
  );
}

/** Gönder düğmesi sayfanın tek ana düğmesidir. Düğme kapalıysa nedeni düğmenin üstünde yazar. */
function Gonderim({ model }: { model: Model }) {
  const { t } = useTranslation();
  const neden = useId();
  return (
    <Bolum baslik={t('crm:eposta.gonderimBasligi')}>
      {model.hazir ? null : (
        <div id={neden}>
          <UyariKutusu baslik={t('crm:eposta.hazirDegil')}>
            {model.hazirCumlesi} {t('crm:eposta.hazirDegilAciklama')}
          </UyariKutusu>
        </div>
      )}
      {model.onizlemeHatasi ? <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu> : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.gonderildi ? (
        <BilgiKutusu>{t('crm:eposta.gonderildi')}</BilgiKutusu>
      ) : (
        <div className={stiller.eylemler}>
          <AnaDugme
            loading={model.bekliyor}
            disabled={!model.hazir}
            aria-describedby={model.hazir ? undefined : neden}
            onClick={() => void model.gonder()}
          >
            {t('crm:eposta.gonder')}
          </AnaDugme>
        </div>
      )}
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
      {!model.onizleme && model.onizlemeHatasi ? (
        <UyariKutusu>{model.onizlemeHatasi}</UyariKutusu>
      ) : null}
      {/* E-posta göndermek kayda yazmaktır. Yazamayan kullanıcı yalnız önizlemeyi görür. */}
      <IzinBilgisi izin={izin} />
      {model.onizleme ? (
        <>
          <Alici model={model} />
          <Sablon model={model} yazabilir={izin.yazabilir} />
          <Ekler onizleme={model.onizleme} />
          {izin.yazabilir ? <Gonderim model={model} /> : null}
        </>
      ) : null}
    </KayitSayfasi>
  );
}

/**
 * E-posta gönderim sayfası. Üç adreste açılır: adayın, fırsatın ve teklifin e-postası.
 * Kullanıcı alıcıyı ve e-postayı görür. İsterse metni e-postanın üstünde değiştirir. Sonra tek düğmeyle gönderir.
 */
export default function EpostaSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.adayKodu ?? parametreler.firsatKodu ?? parametreler.teklifKodu ?? '';
  return <Govde key={`${adresKimligi}-${kod}`} adresKimligi={adresKimligi} kod={kod} />;
}
