import { Input, type InputProps } from 'antd';
import { useId, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SahaKisisi } from '@/baglanti/saha';
import { CEP_BICIMI, TelefonGirisi } from '@/katalog/TelefonGirisi';
import { CheckCircleIcon, PencilSimpleIcon, PhoneIcon } from '@/tasarim/simge';
import { eksikIletisim, kalaniYaz, kartliMi, kisiAdi, okunuyorMu, yazi } from './kartlar';
import { alanIsareti, type AlanIsareti } from './okunanKart';
import { TekSecim } from './SecimSatiri';
import type { KartAkisi } from './useTekKart';
import stiller from './saha.module.css';

const KELIME = { autoCapitalize: 'words', autoCorrect: 'off', spellCheck: false } as const;
const EPOSTA = {
  type: 'email',
  inputMode: 'email',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
} as const;

/** Alanın altındaki kısa işaret. Renk tek başına anlam taşımaz: simge ve cümle birliktedir. */
function KartIsareti({ kimlik, isaret }: { kimlik: string; isaret: AlanIsareti }) {
  const { t } = useTranslation();
  if (!isaret) return null;
  const Simge = isaret === 'okundu' ? CheckCircleIcon : PencilSimpleIcon;
  return (
    <p id={kimlik} className={stiller.isaret} data-isaret={isaret}>
      <Simge aria-hidden size={20} />
      {t(isaret === 'okundu' ? 'saha:okuma.alanOkundu' : 'saha:okuma.alanKontrol')}
    </p>
  );
}

/** Formun bir alanı: ad, giriş yeri ve altındaki tek cümle. Kart okunurken boş alan parıldar. */
export function Alan({
  kimlik,
  ad,
  etiket,
  istegeBagli = false,
  deger,
  hata,
  isaret = null,
  okunuyor = false,
  children,
}: {
  kimlik: string;
  ad: string;
  etiket: string;
  istegeBagli?: boolean;
  deger: string;
  hata?: string | null | undefined;
  isaret?: AlanIsareti;
  okunuyor?: boolean;
  children: (alan: {
    id: string;
    className: string | undefined;
    value: string;
    status: 'error' | undefined;
    'data-sirali': true;
    'aria-describedby': string | undefined;
    'aria-invalid': true | undefined;
  }) => ReactNode;
}) {
  const { t } = useTranslation();
  const id = `${kimlik}-${ad}`;
  const altYazi = hata ? `${id}-hata` : isaret ? `${id}-isaret` : undefined;
  return (
    <div className={stiller.alanGrubu} data-kart-alani={ad}>
      <label htmlFor={id} className={stiller.etiket}>
        {etiket}
        {istegeBagli ? (
          <>
            {' '}
            <span className={stiller.istege}>{t('saha:kart.istegeBagli')}</span>
          </>
        ) : null}
      </label>
      <div data-gecis={okunuyor && deger === '' ? 'parilti' : undefined}>
        {children({
          id,
          className: stiller.alan,
          value: deger,
          status: hata ? 'error' : undefined,
          'data-sirali': true,
          'aria-describedby': altYazi,
          'aria-invalid': hata ? true : undefined,
        })}
      </div>
      {hata ? (
        <p id={`${id}-hata`} role="alert" className={stiller.hata}>
          {hata}
        </p>
      ) : (
        <KartIsareti kimlik={`${id}-isaret`} isaret={isaret} />
      )}
    </div>
  );
}

/** Enter sıradaki alana geçer. Son alanda form gönderilir. */
export function sonrakiAlan(olay: KeyboardEvent<HTMLFormElement>) {
  if (olay.key !== 'Enter' || olay.nativeEvent.isComposing) return;
  if (!(olay.target instanceof HTMLInputElement)) return;
  // Okla seçilen öneri Enter ile yazılır. Kişi aynı alanda kalır, form gönderilmez.
  const etkinOneri = olay.target.getAttribute('aria-activedescendant');
  if (olay.target.getAttribute('aria-expanded') === 'true' && /_\d+$/.test(etkinOneri ?? '')) {
    olay.preventDefault();
    return;
  }
  const alanlar = [...olay.currentTarget.querySelectorAll<HTMLInputElement>('input[data-sirali]')];
  const sira = alanlar.indexOf(olay.target);
  const sonraki = alanlar[sira + 1];
  if (sira < 0 || !sonraki) return;
  olay.preventDefault();
  sonraki.focus();
}

export type KisiHatalari = Partial<Record<'ad' | 'telefon' | 'eposta', string>>;
type KisiAlani = 'ad' | 'telefon' | 'eposta' | 'unvan';

/** Kişinin kendi alanları. Karttan dolan alan işaretlidir, kişi değiştirince işaret kalkar. */
export function useKisiAlanlari(
  model: Pick<KartAkisi, 'kisiyiYaz'>,
  kisi: SahaKisisi,
  kimlik: string,
  hatalar: KisiHatalari,
  /** Alanlar okunur ve kopyalanır ama değişmez. */
  saltOku = false,
) {
  const { t } = useTranslation();
  const okunuyor = okunuyorMu(kisi);
  const yaz = (ad: string, deger: string) =>
    model.kisiyiYaz(kisi.kimlik, (k) => ({ ...k, alanlar: { ...k.alanlar, [ad]: deger } }));
  const ortak = (ad: KisiAlani) => ({
    kimlik,
    ad,
    deger: typeof kisi.alanlar[ad] === 'string' ? kisi.alanlar[ad] : '',
    isaret: alanIsareti(kisi, ad),
    okunuyor,
    hata: ad === 'unvan' ? null : hatalar[ad],
  });
  const metinAlani = (
    ad: Exclude<KisiAlani, 'telefon'>,
    etiket: string,
    ozellikler: InputProps,
  ) => (
    <Alan {...ortak(ad)} etiket={etiket}>
      {(alan) => (
        <Input
          autoComplete="off"
          enterKeyHint="next"
          readOnly={saltOku}
          {...ozellikler}
          {...alan}
          onChange={(olay) => yaz(ad, olay.target.value)}
        />
      )}
    </Alan>
  );
  const telefonlar = kisi.telefonlar ?? [];

  return {
    ad: metinAlani('ad', t('saha:kart.ad'), {
      ...KELIME,
      maxLength: 100,
      'aria-required': true,
      // Kartsız yolda sıradaki iş adı yazmaktır. Kart varsa kişi önce okunan bilgiye bakar.
      ...(kartliMi(kisi) ? {} : { 'data-ilk-odak': true }),
    } as InputProps),
    unvan: metinAlani('unvan', t('saha:kart.unvan'), { ...KELIME, maxLength: 100 }),
    eposta: metinAlani('eposta', t('saha:kart.eposta'), { ...EPOSTA, maxLength: 120 }),
    telefon: (
      <>
        <Alan {...ortak('telefon')} etiket={t('saha:kart.telefon')}>
          {(alan) => (
            <TelefonGirisi
              {...alan}
              enterKeyHint="next"
              readOnly={saltOku}
              placeholder={CEP_BICIMI}
              onChange={(deger) => yaz('telefon', deger)}
            />
          )}
        </Alan>
        {telefonlar.length > 1 && !saltOku ? (
          <TekSecim
            etiket={t('saha:kartlar.numaralar')}
            secenekler={telefonlar.map((numara) => ({ kod: numara, ad: numara, simge: PhoneIcon }))}
            secili={yazi(kisi.alanlar.telefon) || undefined}
            sec={(numara) => yaz('telefon', numara)}
          />
        ) : null}
      </>
    ),
    /** Formun ortak davranışı: Enter sıradaki alana geçer, alandan çıkınca bekleyen kart bilgisi yazılır. */
    form: {
      'data-kisi': kisi.kimlik,
      noValidate: true,
      onKeyDown: sonrakiAlan,
      onBlur(olay: FocusEvent<HTMLFormElement>) {
        const alan = (oge: EventTarget | null) =>
          oge instanceof Element ? oge.closest('[data-kart-alani]') : null;
        if (alan(olay.target) !== alan(olay.relatedTarget)) {
          if (!saltOku) model.kisiyiYaz(kisi.kimlik, kalaniYaz);
        }
      },
    },
  };
}

/**
 * Ana kişide ad ve bir iletişim bilgisi zorunludur. Öteki kişide eksik bilgi engel olmaz.
 * `zorunlu` adı, `iletisim` telefon ya da e-postayı ister.
 */
export function useDenetim(kisi: SahaKisisi, zorunlu: boolean, iletisim = zorunlu) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [denetlendi, setDenetlendi] = useState(false);
  const eksik = eksikIletisim(kisi, iletisim);
  const hatalar: KisiHatalari = {};
  if (denetlendi && zorunlu && !kisiAdi(kisi)) hatalar.ad = t('saha:kart.adBos');
  if (denetlendi && eksik === 'telefonYanlis') hatalar.telefon = t('saha:telefon.yanlis');
  if (denetlendi && eksik === 'epostaYanlis') hatalar.eposta = t('saha:eposta.yanlis');
  if (denetlendi && eksik === 'bos')
    hatalar.telefon = kisiAdi(kisi)
      ? t('saha:kontrol.iletisimYazin', { ad: kisiAdi(kisi) })
      : t('saha:kontrol.iletisimBos');
  return {
    kimlik,
    denetlendi,
    hatalar,
    tamam: eksik === null && (!zorunlu || kisiAdi(kisi) !== ''),
    /** Eksik alanı gösterir ve imleci oraya koyar. */
    goster() {
      setDenetlendi(true);
      const alan =
        !kisiAdi(kisi) && zorunlu ? 'ad' : eksik === 'epostaYanlis' ? 'eposta' : 'telefon';
      document.getElementById(`${kimlik}-${alan}`)?.focus();
    },
  };
}
