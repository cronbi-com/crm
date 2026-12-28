import { Checkbox, Input } from 'antd';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { Acilir } from '@/katalog/Gecis';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { useDosyalar } from '../ortak/useDosyalar';
import eposta from './eposta.module.css';
import gonderim from './gonderim.module.css';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';

interface AdresSatiriOzellikleri {
  model: EpostaGonderimModeli;
  satir: 'cc' | 'bcc';
  etiket: string;
  aciklama: string;
}

/** Adres satırı. Adresler satırdan çıkınca kaydedilir. Yarım yazılmış adres hata vermez. */
function AdresSatiri({ model, satir, etiket, aciklama }: AdresSatiriOzellikleri) {
  const kimlik = useId();
  const [yazilan, setYazilan] = useState<string | null>(null);
  return (
    <div className={eposta.konu}>
      <label htmlFor={kimlik} className={eposta.konuEtiketi}>
        {etiket}
      </label>
      <Input
        id={kimlik}
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={yazilan ?? model[satir].join(', ')}
        aria-describedby={`${kimlik}-aciklama`}
        readOnly={model.bekliyor || model.kilitli}
        onChange={(olay) => setYazilan(olay.target.value)}
        onBlur={() => {
          if (yazilan !== null) model.adresYaz(satir, yazilan);
          setYazilan(null);
        }}
      />
      <p id={`${kimlik}-aciklama`} className={stiller.ikincilCumle}>
        {aciklama}
      </p>
    </div>
  );
}

/** E-postanın kopyasını alacak kişiler. Satırlar kapalı başlar. Adres yazıldıysa açık kalır. */
export function CcVeBcc({ model }: { model: EpostaGonderimModeli }) {
  const { t } = useTranslation();
  const dolu = model.cc.length + model.bcc.length > 0;
  // Satırlar açılınca açık kalır. Adres kaydedilirken hiçbir parça yer değiştirmez.
  // Yer değişseydi kullanıcının o anda bastığı düğme parmağının altından kayardı.
  const [acik, setAcik] = useState(dolu);
  const ilkSatir = useRef<HTMLDivElement>(null);
  if (model.kilitli && !dolu) return null;
  return (
    <div>
      {acik ? null : (
        <IkincilDugme
          onClick={() => {
            flushSync(() => setAcik(true));
            // Basılan düğme kalkar. Odak ilk adres satırına geçer.
            ilkSatir.current?.querySelector('input')?.focus();
          }}
        >
          {t('crm:eposta.kopya.ac')}
        </IkincilDugme>
      )}
      <Acilir acik={acik}>
        <div ref={ilkSatir} className={gonderim.adresler}>
          <p className={stiller.ikincilCumle}>{t('crm:eposta.kopya.ayir')}</p>
          <AdresSatiri
            model={model}
            satir="cc"
            etiket={t('crm:eposta.kopya.cc')}
            aciklama={t('crm:eposta.kopya.ccAciklama')}
          />
          <AdresSatiri
            model={model}
            satir="bcc"
            etiket={t('crm:eposta.kopya.bcc')}
            aciklama={t('crm:eposta.kopya.bccAciklama')}
          />
        </div>
      </Acilir>
    </div>
  );
}

interface DosyaSecimiOzellikleri {
  model: EpostaGonderimModeli;
  kayitTuru: 'aday' | 'firsat';
  kayitKodu: string;
}

/**
 * E-postaya eklenecek dosyalar. Kullanıcı kaydın dosyalarından seçer ya da yeni dosya ekler.
 * Yeni dosya önce kayda eklenir. Böylece tür, boyut ve izin kuralları aynı kalır.
 */
export function DosyaSecimi({ model, kayitTuru, kayitKodu }: DosyaSecimiOzellikleri) {
  const { t } = useTranslation();
  const dosyalar = useDosyalar(kayitTuru, kayitKodu);
  const girdi = useRef<HTMLInputElement>(null);
  if (dosyalar.durum === 'yukleniyor') {
    return <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  }
  if (dosyalar.durum === 'hata') {
    return (
      <HataDurumu
        baslik={t('crm:dosyalar.yuklenemedi')}
        aciklama={dosyalar.hataMesaji}
        tekrarDene={dosyalar.tekrarDene}
        yuzey="yok"
      />
    );
  }
  async function ekle(dosya: File | null) {
    const kod = await dosyalar.ekle(dosya);
    if (kod) model.dosyaSec(kod, true);
  }
  return (
    <>
      <p className={stiller.cumle}>{t('crm:eposta.dosya.aciklama')}</p>
      {dosyalar.dosyalar.length > 0 ? (
        <ul className={stiller.cumleler} aria-label={t('crm:eposta.dosya.liste')}>
          {dosyalar.dosyalar.map((dosya) => (
            <li key={dosya.kod}>
              <Checkbox
                className={stiller.gorevKutusu}
                checked={model.ekler.includes(dosya.kod)}
                disabled={model.bekliyor}
                onChange={(olay) => model.dosyaSec(dosya.kod, olay.target.checked)}
              >
                {dosya.ad}
                <br />
                <span className={stiller.ikincilCumle}>{dosya.boyutCumlesi}</span>
              </Checkbox>
            </li>
          ))}
        </ul>
      ) : (
        <p className={stiller.ikincilCumle}>{t('crm:dosyalar.bos')}</p>
      )}
      <p className={stiller.ikincilCumle}>{dosyalar.kural}</p>
      {/* Dosya girdisi görünmez. Ekran okuyucu girdinin etiketini okur. */}
      <input
        ref={girdi}
        type="file"
        accept={dosyalar.kabul}
        aria-label={t('crm:dosyalar.girdiEtiketi')}
        tabIndex={-1}
        className={stiller.gorselGizli}
        onChange={(olay) => {
          void ekle(olay.target.files?.[0] ?? null);
          olay.target.value = '';
        }}
      />
      <EylemSatiri>
        <IkincilDugme
          loading={dosyalar.ekleniyor}
          disabled={model.bekliyor}
          onClick={() => girdi.current?.click()}
        >
          {t('crm:eposta.dosya.yeni')}
        </IkincilDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={dosyalar.sonuc} hata={dosyalar.hata} />
    </>
  );
}
