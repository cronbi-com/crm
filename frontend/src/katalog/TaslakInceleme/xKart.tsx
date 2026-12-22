/**
 * `taslak-degisiklik` asistan kartı: X Cards katalog kaydı, veri doğrulaması ve çizimi.
 *
 * Kart yalnız taslağın özetini, değişen alanları ve normal ekrana bağlantıyı gösterir.
 * Kartta onay düğmesi yoktur. Onay her zaman normal ekranda, iki adımla verilir.
 *
 * Bağlantı noktası: asistan kart kataloğunu yöneten ekip kartı şu üç adımla açar.
 * 1. `KART_KATALOGU` yerine `taslakDegisiklikKartiniKaydet(KART_KATALOGU)` sonucunu kaydeder.
 * 2. Doğrulama haritasına `taslak-degisiklik` için `taslakKartAlanlariMi` işlevini ekler.
 * 3. Bileşen haritasına `TaslakDegisiklikKarti` bileşenini ekler.
 */
import { Link } from '@tanstack/react-router';
import { registerCatalog, type Catalog } from '@ant-design/x-card';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { tarihGunu } from '@/uygulama/bicim';
import stiller from './xKart.module.css';

export const TASLAK_KART_KIMLIGI = 'taslak-degisiklik';
export const TASLAK_BILESEN_ADI = 'TaslakDegisiklikKarti';

export interface TaslakKartAlanlari {
  /** Taslağın kimliği, örneğin `T-0001`. */
  taslak_kimligi: string;
  surum: number;
  ozet: string;
  farklar: Array<{ etiket: string; once: string; sonra: string }>;
  onay_turu: 'para' | 'kural';
  /** Taslağın inceleneceği normal ekran. Yalnız uygulama içi yol. */
  adres: string;
  eylem_metni: string;
}

export interface TaslakKarti {
  baslik: string;
  kaynak: { baslik: string; adres: string };
  /** `YYYY-AA-GG` biçiminde veri günü. */
  zaman: string;
  alanlar: TaslakKartAlanlari;
}

type Nesne = Record<string, unknown>;
const nesne = (d: unknown): d is Nesne => typeof d === 'object' && d !== null && !Array.isArray(d);
const metin = (d: unknown): d is string => typeof d === 'string';
/** Yalnız uygulama içi yol. "//" ve "/\\" başka siteye gidebilir. Boşluk da kabul edilmez. */
const IC_YOL = /^\/(?![/\\])[^\s\\]*$/;

/** Kart verisini doğrular. Geçmezse kart çizilmez. */
export function taslakKartAlanlariMi(a: unknown): a is TaslakKartAlanlari {
  return (
    nesne(a) &&
    metin(a.taslak_kimligi) &&
    Number.isInteger(a.surum) &&
    Number(a.surum) > 0 &&
    metin(a.ozet) &&
    (a.onay_turu === 'para' || a.onay_turu === 'kural') &&
    metin(a.adres) &&
    IC_YOL.test(a.adres) &&
    metin(a.eylem_metni) &&
    Array.isArray(a.farklar) &&
    a.farklar.every((f) => nesne(f) && metin(f.etiket) && metin(f.once) && metin(f.sonra))
  );
}

const kartOzelligi = {
  type: 'object' as const,
  properties: { kart: { type: 'object' } },
  required: ['kart'],
};

/**
 * Kartı verilen X Cards kataloğuna ekler ve kataloğu yeniden kaydeder.
 * Verilen katalog değişmez. Yeni katalog döner.
 */
export function taslakDegisiklikKartiniKaydet(katalog: Catalog): Catalog {
  const yeni: Catalog = {
    ...katalog,
    components: { ...katalog.components, [TASLAK_BILESEN_ADI]: kartOzelligi },
  };
  registerCatalog(yeni);
  return yeni;
}

function adresiAyir(adres: string): { yol: string; arama: Record<string, string> } {
  const [yol = '/', sorgu = ''] = adres.split('?', 2);
  return { yol, arama: Object.fromEntries(new URLSearchParams(sorgu)) };
}

/**
 * Taslak değişiklik kartı. Örnek asistan çıktısı olduğu yazılır.
 * Kart onay vermez. Yalnız taslağın inceleneceği ekrana bağlantı verir.
 */
export function TaslakDegisiklikKarti({ kart }: { kart: TaslakKarti }) {
  const { t } = useTranslation();
  const baslik = useId();
  const a = kart.alanlar;
  const hedef = adresiAyir(a.adres);
  const kaynak = adresiAyir(kart.kaynak.adres);
  return (
    <article aria-labelledby={baslik} className={stiller.kart} data-kart={TASLAK_KART_KIMLIGI}>
      <div className={stiller.ust}>
        <h3 id={baslik} className={stiller.baslik}>
          {kart.baslik}
        </h3>
        <DurumEtiketi durum="taslak" metin={t('taslak:kart.ornekTaslak')} />
      </div>
      <p className={stiller.metin}>{a.ozet}</p>
      {a.farklar.length > 0 ? (
        <ul className={stiller.farklar}>
          {a.farklar.map((f) => (
            <li key={f.etiket}>
              {t('taslak:onay.degisiklik', { etiket: f.etiket, once: f.once, sonra: f.sonra })}
            </li>
          ))}
        </ul>
      ) : null}
      <p className={stiller.not}>
        {a.onay_turu === 'para' ? t('taslak:kart.para') : t('taslak:kart.kural')}{' '}
        {t('taslak:kart.insanOnayi')}
      </p>
      <Link to={hedef.yol} search={hedef.arama} className={stiller.eylem}>
        {a.eylem_metni}
      </Link>
      <p className={stiller.alt}>
        <Link to={kaynak.yol} search={kaynak.arama} className={stiller.baglanti}>
          {kart.kaynak.baslik}
        </Link>{' '}
        <time dateTime={kart.zaman}>{tarihGunu(kart.zaman)}</time>
      </p>
    </article>
  );
}

/** Asistan kataloğunun tek seferde alacağı kayıt. */
export const taslakDegisiklikKaydi = {
  kimlik: TASLAK_KART_KIMLIGI,
  bilesenAdi: TASLAK_BILESEN_ADI,
  dogrula: taslakKartAlanlariMi,
  Bilesen: TaslakDegisiklikKarti,
  kaydet: taslakDegisiklikKartiniKaydet,
} as const;
