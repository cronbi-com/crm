import { AutoComplete, Form } from 'antd';
import { createContext, useContext, useState, type ReactElement } from 'react';
import { useAcilirYerlesimi } from '@/katalog/MarkaliSecim/acilirYerlesimi';
import type { JsonSema } from './sema';
import stiller from './SemaForm.module.css';
import { useListeAdi } from './useListeAdi';

/** `x-oneri` taşıyan alanların önerileri. Anahtar, şemadaki kaynağın adıdır. Örneğin "kurum". */
export type SemaFormOnerileri = Readonly<
  Record<
    string,
    | {
        /** Yazılan metne uyan adlar. */
        secenekler: readonly string[];
        /** Kullanıcı yazdıkça çağrılır. */
        ara: (metin: string) => void;
      }
    | {
        /** Adları ekranda süzer. İkinci değer, `bagli` alanında yazan metindir. */
        yerel: (metin: string, bagliDeger: string) => readonly string[];
        /** Önerileri daraltan alanın adı. Örneğin ilçe önerileri şehre bağlıdır. */
        bagli: string;
        /** `bagli` alan değişince değer ona uymuyorsa doğru döner. O zaman değer formdan kalkar. */
        uymaz?: (metin: string, bagliDeger: string) => boolean;
        /** Kalkan değerleri söyleyen cümle. `bagli` alanın altında yazar. */
        kalktiMetni?: (adlar: readonly string[], bagliDeger: string) => string;
      }
  >
>;

/** Yazılan metne uyan adlar. Kaynak yoksa ya da daha gelmediyse boştur. */
export function onerilenAdlar(
  oneri: SemaFormOnerileri[string] | undefined,
  metin: string,
  bagliDeger: unknown,
): readonly string[] {
  if (!oneri) return [];
  if ('secenekler' in oneri) return oneri.secenekler;
  return oneri.yerel(metin, typeof bagliDeger === 'string' ? bagliDeger : '');
}

export interface KalkanDegerler {
  /** Değişen alan. Cümle bu alanın altında yazar. */
  alan: string;
  /** Kalkan alanlar. */
  alanlar: readonly string[];
  metin: string;
}

/** `degisen` alana artık uymayan değerler. Hepsi uyuyorsa ya da öneri daha gelmediyse `null` döner. */
export function uymayanDegerler(
  { properties = {} }: JsonSema,
  oneriler: SemaFormOnerileri,
  veri: Readonly<Record<string, unknown>>,
  degisen: string,
): KalkanDegerler | null {
  const bagli = veri[degisen];
  if (typeof bagli !== 'string') return null;
  const adlar: string[] = [];
  const alanlar: string[] = [];
  let metin = '';
  for (const [ad, { 'x-oneri': kaynak }] of Object.entries(properties)) {
    const oneri = kaynak ? oneriler[kaynak] : undefined;
    const deger = veri[ad];
    if (!oneri || !('yerel' in oneri) || oneri.bagli !== degisen || ad === degisen) continue;
    if (typeof deger !== 'string' || !deger || !oneri.uymaz?.(deger, bagli)) continue;
    alanlar.push(ad);
    adlar.push(deger);
    metin = oneri.kalktiMetni?.(adlar, bagli) ?? '';
  }
  return alanlar.length > 0 ? { alan: degisen, alanlar, metin } : null;
}

/** Yeri baştan durur, metni sonra gelir. Ekran okuyucu metni böyle okur. */
export function KalkanBildirimi({ metin }: { metin: string | undefined }) {
  return (
    <p role="status" className={stiller.kalkan} data-parca="kalkan-secim">
      {metin}
    </p>
  );
}

export const KalkanBaglami = createContext<KalkanDegerler | null>(null);

export const OneriBaglami = createContext<SemaFormOnerileri>({});

/**
 * Serbest metin kutusu. Yazılan metne uyan adları önerir. Öneriyi seçmek zorunlu değildir.
 * Öneri yoksa düz metin kutusu gibi çalışır. `children` verilirse kutunun kendisi odur.
 */
export function OneriKutusu({
  adlar,
  ara,
  baslik,
  id,
  className,
  ...ozellikler
}: {
  adlar: readonly string[];
  /** Öneriler sunucudan aranıyorsa kullanıcı yazdıkça çağrılır. */
  ara?: ((metin: string) => void) | undefined;
  /** Açılan listenin adı. */
  baslik?: string | undefined;
  id?: string | undefined;
  className?: string | undefined;
  value?: string;
  status?: 'error' | undefined;
  onChange?: ((deger: string) => void) | undefined;
  children?: ReactElement;
}) {
  const [acik, setAcik] = useState(false);
  const secenekler = adlar.map((ad) => ({ value: ad, label: ad }));
  const { yerlesim, olc } = useAcilirYerlesimi(id, acik, secenekler.length);
  useListeAdi(id, baslik, acik, secenekler.length);
  return (
    <AutoComplete
      {...ozellikler}
      id={id}
      options={secenekler}
      // Sunucu ya da kaynağın kendisi süzer. Yazılan ada tam uyan seçenek kendiliğinden seçilmez.
      filterOption={false}
      defaultActiveFirstOption={false}
      showSearch={{ onSearch: (metin) => ara?.(metin) }}
      placement={yerlesim.placement}
      listHeight={yerlesim.listHeight}
      // Kutudan çıkınca liste kapalı sayılır. Yoksa değer kalkınca liste kendiliğinden açılırdı.
      open={acik}
      onBlur={() => setAcik(false)}
      onOpenChange={(durum) => {
        if (durum) olc();
        setAcik(durum);
      }}
      className={[stiller.kontrol, className].filter(Boolean).join(' ')}
    />
  );
}

/** Şema formunun önerili alanı. Form.Item kimliği ve değeri verir. Önerileri formu kuran ekran sağlar. */
export function OneriliMetin({
  ad,
  kaynak,
  ...ozellikler
}: {
  /** Alanın şemadaki adı. */
  ad: string;
  kaynak: string;
  baslik?: string;
  id?: string;
  value?: string;
  onChange?: (deger: string) => void;
}) {
  const oneriler = useContext(OneriBaglami);
  const kalkan = useContext(KalkanBaglami);
  const oneri = oneriler[kaynak];
  const yerel = oneri && 'yerel' in oneri ? oneri : null;
  const bagliDeger: unknown = Form.useWatch(
    (veri: Record<string, unknown>) => (yerel ? veri[yerel.bagli] : undefined),
    Form.useFormInstance(),
  );
  // Öteki alanlar bu alana bağlıysa kalkan değerler burada yazar.
  const bagliOlan = Object.values(oneriler).some((o) => 'yerel' in o && o.uymaz && o.bagli === ad);
  return (
    <>
      <OneriKutusu
        {...ozellikler}
        adlar={onerilenAdlar(oneri, ozellikler.value ?? '', bagliDeger)}
        ara={oneri && 'ara' in oneri ? oneri.ara : undefined}
      />
      {bagliOlan ? (
        <KalkanBildirimi metin={kalkan?.alan === ad ? kalkan.metin : undefined} />
      ) : null}
    </>
  );
}
