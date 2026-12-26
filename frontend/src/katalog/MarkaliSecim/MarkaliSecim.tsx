import { Select } from 'antd';
import type { SelectProps } from 'antd';
import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import stiller from './MarkaliSecim.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { secenekSayisiniSay, useAcilirYerlesimi } from './acilirYerlesimi';
import { tanim } from './tanim';
import { kararVer, SECIM_KURALLARI } from '@/tasarim/sistem/kurallar';

type OrtakOzellikler<D extends string | string[]> = Omit<SelectProps<D>, 'mode'> & {
  /** Görünür etiket. Seçim kutusuna bağlanır. */
  etiket: string;
  /**
   * Kutunun içinde yazan kısa ad. Örnek: "Durum". Verilirse etiket kutunun üstünde çizilmez.
   * Araç satırında kullanılır: kutu tek satır yer tutar. Tam etiketi ekran okuyucu okur.
   */
  kisaEtiket?: string;
  /** Doğruysa etiket görünmez, yalnız ekran okuyucu okur. Anlamı satırın kendisi söylüyorsa kullanılır. */
  gizliEtiket?: boolean;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};
export type MarkaliSecimOzellikleri = OrtakOzellikler<string>;
export type MarkaliCokluSecimOzellikleri = OrtakOzellikler<string[]>;

function birlestir(...siniflar: (string | undefined)[]): string {
  return siniflar.filter(Boolean).join(' ');
}

function SecimKutusu<D extends string | string[]>({
  etiket,
  kisaEtiket,
  gizliEtiket = false,
  prefix,
  ai,
  id,
  className,
  classNames,
  open,
  onOpenChange,
  onKeyDown,
  placement,
  listHeight,
  ...digerleri
}: OrtakOzellikler<D> & { mode?: 'multiple' }) {
  const [icAcik, setIcAcik] = useState(false);
  const acik = open ?? icAcik;
  const uretilen = useId();
  const kutuKimligi = id ?? `secim-${uretilen}`;
  const etiketKimligi = `${kutuKimligi}-etiket`;
  // Uzun listede kullanıcı yazarak arar. Sınırı tasarım kuralı verir.
  const aramali =
    kararVer(SECIM_KURALLARI, { secenekSayisi: secenekSayisiniSay(digerleri.options) }) ===
    'aramali';
  // Liste açılmadan önce boş yer ölçülür. Liste ekrandan taşmaz ve kendi kutusunu örtmez.
  // Liste açıkken gerçek satır boyu ve içerik izlenir: seçenekler sonradan da gelebilir.
  const { yerlesim, olc } = useAcilirYerlesimi(
    kutuKimligi,
    acik,
    secenekSayisiniSay(digerleri.options),
  );

  function acikDegisti(yeni: boolean) {
    if (yeni) olc();
    setIcAcik(yeni);
    onOpenChange?.(yeni);
  }

  // APG seçim kutusu: kapalıyken aşağı ve yukarı ok listeyi açar.
  function tusBasildi(olay: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(olay);
    if (!acik && (olay.key === 'ArrowDown' || olay.key === 'ArrowUp')) {
      olay.preventDefault();
      acikDegisti(true);
    }
  }
  const ekSiniflar = typeof classNames === 'object' ? classNames : undefined;

  // Gözün gördüğü söz, kutunun adında da geçmelidir. Sesle kumanda eden kişi gördüğü sözü söyler.
  const kisaKimligi = `${etiketKimligi}-kisa`;
  const kisaAdEksik =
    kisaEtiket !== undefined &&
    !etiket.toLocaleLowerCase('tr').includes(kisaEtiket.toLocaleLowerCase('tr'));

  // antd açılan listeye ad vermez. Ekran okuyucu listeyi etiketin adıyla okusun.
  useEffect(() => {
    if (!acik) return undefined;
    const adVer = () => {
      const liste = document.getElementById(`${kutuKimligi}_list`);
      if (liste?.getAttribute('role') === 'listbox') {
        liste.setAttribute('aria-labelledby', etiketKimligi);
      }
    };
    adVer();
    const zamanlayici = window.setTimeout(adVer, 0);
    return () => window.clearTimeout(zamanlayici);
  }, [acik, kutuKimligi, etiketKimligi]);

  return (
    <div
      className={stiller.alan}
      data-satir-ici={kisaEtiket ? '' : undefined}
      data-gizli-etiket={gizliEtiket || undefined}
      {...aiOznitelikleri('markali-secim', ai, tanim.ai.eylemler)}
    >
      <label id={etiketKimligi} htmlFor={kutuKimligi} className={stiller.etiket}>
        {etiket}
      </label>
      <Select<D>
        {...(aramali ? { showSearch: { optionFilterProp: 'label' } } : {})}
        {...digerleri}
        id={kutuKimligi}
        prefix={
          kisaEtiket ? (
            <span id={kisaKimligi} className={stiller.icEtiket} aria-hidden="true">
              {`${kisaEtiket}:`}
            </span>
          ) : (
            prefix
          )
        }
        // Kutu dar olabilir. Açılan listede seçeneğin tam adı görünür.
        popupMatchSelectWidth={kisaEtiket ? false : digerleri.popupMatchSelectWidth}
        aria-labelledby={kisaAdEksik ? `${kisaKimligi} ${etiketKimligi}` : etiketKimligi}
        open={acik}
        onOpenChange={acikDegisti}
        onKeyDown={tusBasildi}
        placement={placement ?? yerlesim.placement}
        listHeight={listHeight ?? yerlesim.listHeight}
        className={birlestir(stiller.kutu, className)}
        classNames={{
          ...ekSiniflar,
          popup: {
            ...ekSiniflar?.popup,
            root: birlestir(stiller.acilir, ekSiniflar?.popup?.root),
            listItem: birlestir(stiller.secenek, ekSiniflar?.popup?.listItem),
          },
        }}
      />
    </div>
  );
}

/**
 * Markalı seçim kutusu.
 * İşletim sisteminin açılır listesini kullanmaz. Ant Design Select kullanır.
 * Etiket görünür ve seçim kutusuna bağlıdır.
 */
export function MarkaliSecim(ozellikler: MarkaliSecimOzellikleri) {
  return <SecimKutusu<string> {...ozellikler} />;
}

/** Birden çok seçenek alan kutu. Seçilenlerin adı tek satırda virgülle yazar. Kutu büyümez. */
export function MarkaliCokluSecim(ozellikler: MarkaliCokluSecimOzellikleri) {
  return (
    <SecimKutusu<string[]>
      maxTagCount={0}
      maxTagPlaceholder={(secilen) => secilen.map((s) => s.label ?? s.value).join(', ')}
      optionFilterProp="label"
      {...ozellikler}
      mode="multiple"
    />
  );
}
