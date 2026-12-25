import { Input } from 'antd';
import type { InputProps } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { ayir, bicimle, birlestir, rakamlar, type TelefonParcasi } from './numara';
import { tanim } from './tanim';
import stiller from './TelefonGirisi.module.css';
import { ULKELER, ulkeBul, ulkeUyarMi, VARSAYILAN_ULKE } from './ulkeler';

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

/** Açılan listenin genişliği. En dar ekrana (320 piksel) sığar. */
const LISTE_GENISLIGI = 276;

const SECENEKLER = ULKELER.map((ulke) => ({ value: ulke.iso, label: ulke.ad }));

function Bayrak({ children }: { children: string }) {
  return (
    <span className={stiller.bayrak} aria-hidden="true">
      {children}
    </span>
  );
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
      <MarkaliSecim
        etiket={t('form:telefon.ulke')}
        gizliEtiket
        variant="borderless"
        className={stiller.secim}
        disabled={disabled}
        value={parca.ulke.iso}
        options={SECENEKLER}
        onChange={ulkeSec}
        popupMatchSelectWidth={LISTE_GENISLIGI}
        notFoundContent={t('form:telefon.ulkeBulunamadi')}
        showSearch={{
          filterOption: (yazilan, secenek) => {
            const ulke = ulkeBul(String(secenek?.value));
            return ulke !== undefined && ulkeUyarMi(ulke, yazilan);
          },
        }}
        labelRender={({ value: iso }) => {
          const ulke = ulkeBul(String(iso));
          return ulke ? (
            <span className={stiller.secili}>
              <Bayrak>{ulke.bayrak}</Bayrak>
              <span>{`+${ulke.kod}`}</span>
            </span>
          ) : null;
        }}
        optionRender={(secenek) => {
          const ulke = ulkeBul(String(secenek.value));
          return ulke ? (
            <span className={stiller.satir}>
              <Bayrak>{ulke.bayrak}</Bayrak>
              <span className={stiller.ad}>{ulke.ad}</span>
              <span className={stiller.kod}>{`+${ulke.kod}`}</span>
            </span>
          ) : null;
        }}
      />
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
          placeholder ??
          (parca.ulke.iso === VARSAYILAN_ULKE ? t('form:telefon.numaraOrnegi') : undefined)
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
