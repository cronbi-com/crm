import { AutoComplete, Form } from 'antd';
import { createContext, useContext, useState, type ReactElement } from 'react';
import { useAcilirYerlesimi } from '@/katalog/MarkaliSecim/acilirYerlesimi';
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
  kaynak,
  ...ozellikler
}: {
  kaynak: string;
  baslik?: string;
  id?: string;
  value?: string;
  onChange?: (deger: string) => void;
}) {
  const oneri = useContext(OneriBaglami)[kaynak];
  const yerel = oneri && 'yerel' in oneri ? oneri : null;
  const bagliDeger: unknown = Form.useWatch(
    (veri: Record<string, unknown>) => (yerel ? veri[yerel.bagli] : undefined),
    Form.useFormInstance(),
  );
  return (
    <OneriKutusu
      {...ozellikler}
      adlar={onerilenAdlar(oneri, ozellikler.value ?? '', bagliDeger)}
      ara={oneri && 'ara' in oneri ? oneri.ara : undefined}
    />
  );
}
