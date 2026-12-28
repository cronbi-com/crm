import { Input } from 'antd';
import type { InputProps } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { ayir, bicimle, birlestir, rakamlar, type TelefonParcasi } from './numara';
import { tanim } from './tanim';
import stiller from './TelefonGirisi.module.css';
import { UlkeSecici } from './UlkeSecici';
import { ulkeBul, VARSAYILAN_ULKE } from './ulkeler';

export interface TelefonGirisiOzellikleri extends Omit<
  InputProps,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode' | 'prefix' | 'suffix'
> {
  /** Ülke koduyla telefon. Örneğin `+90 555 000 00 00`. */
  value?: string;
  /** Yeni değeri verir. Numara boşsa boş metin gelir. */
  onChange?: (deger: string) => void;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/**
 * Telefon girişi. Ülke seçimi ve numara tek çerçevededir. Ülke soldadır. Ülke Türkiye ile başlar.
 * Kimlik ve erişilebilirlik öznitelikleri numara kutusuna gider: etiket numarayı adlandırır.
 */
export function TelefonGirisi({
  value,
  onChange,
  onBlur,
  className,
  disabled,
  placeholder,
  ai,
  ...digerleri
}: TelefonGirisiOzellikleri) {
  const { t } = useTranslation();
  const [secili, setSecili] = useState(VARSAYILAN_ULKE);
  // Tek 0 kayda yazılmaz ama kutuda bekler: ardından 0 gelirse kişi 0049 gibi bir ülke kodu yazıyordur.
  const [bekleyenSifir, setBekleyenSifir] = useState(false);
  const metin = value ?? '';
  const parca = useMemo(() => ayir(metin, secili), [metin, secili]);

  function yaz(yeni: TelefonParcasi) {
    setSecili(yeni.ulke.iso);
    const deger = birlestir(yeni);
    if (deger !== metin) onChange?.(deger);
  }

  function ulkeSec(iso: string) {
    const ulke = ulkeBul(iso);
    if (!ulke) return;
    const numara = parca.eksikKod ? '' : parca.numara;
    yaz({ ulke, numara, eksikKod: false });
  }

  // antd kutunun içine tıklanınca odağı numaraya taşır. Ülke seçimi bu tıklamayı yukarı vermez.
  const ulkeSecimi = (
    <div className={stiller.ulke} onClick={(olay) => olay.stopPropagation()}>
      <UlkeSecici ulke={parca.ulke} sec={ulkeSec} disabled={disabled || digerleri.readOnly} />
    </div>
  );

  return (
    <div
      className={[stiller.kok, className].filter(Boolean).join(' ')}
      {...aiOznitelikleri('telefon-girisi', ai, tanim.ai.eylemler)}
    >
      <Input
        {...digerleri}
        prefix={ulkeSecimi}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        disabled={disabled}
        className={stiller.numara}
        placeholder={
          // Örnek numara Türkiye biçimindedir. Başka ülkede yanıltmasın diye gösterilmez.
          parca.ulke.iso === VARSAYILAN_ULKE
            ? (placeholder ?? t('form:telefon.numaraOrnegi'))
            : t('form:telefon.numaraYazin')
        }
        value={bekleyenSifir && parca.numara === '' ? '0' : parca.numara}
        onChange={(olay) => {
          setBekleyenSifir(olay.target.value.trim() === '0');
          yaz(ayir(olay.target.value, parca.ulke.iso));
        }}
        onBlur={(olay) => {
          setBekleyenSifir(false);
          // Ülke kodu olmayan eski değer kullanıcı dokunmadan değişmez.
          if (metin.startsWith('+') && rakamlar(parca.numara) !== '') yaz(bicimle(parca));
          onBlur?.(olay);
        }}
      />
    </div>
  );
}
