import { Input } from 'antd';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from './crm.module.css';

export interface SuzgecOzellikleri {
  baslik: string;
  araEtiketi: string;
  /** Adresteki arama metni. Değişince alan yeniden kurulur. */
  ara: string | undefined;
  aramaYap: (ara: string) => void;
  /** Süzgeç seçiliyse temizleme düğmesi görünür. */
  secili: boolean;
  temizle: () => void;
  /** Temizleme düğmesinin adı. Verilmezse "Süzgeci temizleyin" yazar. */
  temizleEtiketi?: string;
  /** Aramanın altındaki ek seçim. Örneğin durum seçimi. */
  children?: ReactNode;
}

/**
 * Liste süzgeci: arama alanı ve isteğe bağlı ek seçim.
 * Arama gönderilince adrese yazılır. Alanın görünür bir etiketi vardır.
 */
export function Suzgec({
  baslik,
  araEtiketi,
  ara,
  aramaYap,
  secili,
  temizle,
  temizleEtiketi,
  children,
}: SuzgecOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const araKimligi = useId();
  const [metin, setMetin] = useState(ara ?? '');

  function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    aramaYap(metin);
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      <form
        className={stiller.arama}
        role="search"
        aria-labelledby={baslikKimligi}
        onSubmit={gonder}
      >
        <label htmlFor={araKimligi} className={stiller.etiket}>
          {araEtiketi}
        </label>
        <div className={stiller.aramaSatiri}>
          <Input
            id={araKimligi}
            type="search"
            enterKeyHint="search"
            className={stiller.aramaKutusu}
            value={metin}
            placeholder={t('crm:suzgec.araIpucu')}
            autoComplete="off"
            onChange={(olay) => setMetin(olay.target.value)}
          />
          <IkincilDugme htmlType="submit">{t('crm:suzgec.bul')}</IkincilDugme>
        </div>
      </form>
      {/* Seçimler geniş ekranda yan yana, dar ekranda alt alta durur. */}
      {children ? (
        <div className={stiller.suzgecSecimleri} data-suzgec-secimleri>
          {children}
        </div>
      ) : null}
      {secili ? (
        <div className={stiller.eylemler}>
          <IkincilDugme onClick={temizle}>{temizleEtiketi ?? t('crm:suzgec.temizle')}</IkincilDugme>
        </div>
      ) : null}
    </section>
  );
}
