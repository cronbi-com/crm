import { AutoComplete } from 'antd';
import { createContext, useContext, useState } from 'react';
import { useAcilirYerlesimi } from '@/katalog/MarkaliSecim/acilirYerlesimi';
import stiller from './SemaForm.module.css';
import { useListeAdi } from './useListeAdi';

/** `x-oneri` taşıyan alanların önerileri. Anahtar, şemadaki kaynağın adıdır. Örneğin "kurum". */
export type SemaFormOnerileri = Readonly<
  Record<
    string,
    {
      /** Yazılan metne uyan adlar. */
      secenekler: readonly string[];
      /** Kullanıcı yazdıkça çağrılır. */
      ara: (metin: string) => void;
    }
  >
>;

export const OneriBaglami = createContext<SemaFormOnerileri>({});

/**
 * Serbest metin alanı. Kullanıcı yazdıkça var olan adları önerir. Öneriyi seçmek zorunlu değildir.
 * Form.Item kimliği ve değeri bu bileşene verir. Önerileri formu kuran ekran sağlar.
 */
export function OneriliMetin({
  kaynak,
  baslik,
  id,
  ...ozellikler
}: {
  kaynak: string;
  baslik?: string;
  id?: string;
  value?: string;
  onChange?: (deger: string) => void;
}) {
  const oneri = useContext(OneriBaglami)[kaynak];
  const [acik, setAcik] = useState(false);
  const secenekler = (oneri?.secenekler ?? []).map((ad) => ({ value: ad, label: ad }));
  const { yerlesim, olc } = useAcilirYerlesimi(id, acik, secenekler.length);
  useListeAdi(id, baslik, acik, secenekler.length);
  return (
    <AutoComplete
      {...ozellikler}
      id={id}
      options={secenekler}
      // Sunucu süzer. Yazılan ada tam uyan seçenek kendiliğinden seçilmez.
      filterOption={false}
      defaultActiveFirstOption={false}
      showSearch={{ onSearch: (metin) => oneri?.ara(metin) }}
      placement={yerlesim.placement}
      listHeight={yerlesim.listHeight}
      onOpenChange={(durum) => {
        if (durum) olc();
        setAcik(durum);
      }}
      className={stiller.kontrol}
    />
  );
}
