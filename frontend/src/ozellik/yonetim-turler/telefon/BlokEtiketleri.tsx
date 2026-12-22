import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import type { MatrisBlogu } from '../useTurMatrisi';
import stiller from './telefon.module.css';

/** Tek blok etiketi. Var olan blok onay, olmayan blok çarpı işareti taşır. */
export function BlokEtiketi({ ad, uygulanir }: { ad: string; uygulanir: boolean }) {
  const { t } = useTranslation();
  return (
    <Tag
      className={stiller.etiket}
      data-durum={uygulanir ? 'var' : 'yok'}
      variant="filled"
      icon={uygulanir ? <CheckOutlined aria-hidden /> : <CloseOutlined aria-hidden />}
    >
      {ad}
      <span className={stiller.gizli}>
        {uygulanir
          ? t('yonetim-turler:matris.uygulanirEki')
          : t('yonetim-turler:matris.uygulanmazEki')}
      </span>
    </Tag>
  );
}

/**
 * Türün blokları iki küme olarak yazılır: uygulananlar ve uygulanmayanlar.
 * Anlam renge bağlı değildir. Küme başlığı ve işaret aynı şeyi söyler.
 */
export function BlokEtiketleri({
  uygulananlar,
  uygulanmayanlar,
}: {
  uygulananlar: MatrisBlogu[];
  uygulanmayanlar: MatrisBlogu[];
}) {
  const { t } = useTranslation();
  return (
    <>
      {uygulananlar.length > 0 ? (
        <div className={stiller.ickume}>
          <h4 className={stiller.altBaslik}>{t('yonetim-turler:matris.uygulananlar')}</h4>
          <ul className={stiller.etiketler} role="list">
            {uygulananlar.map((b) => (
              <li key={b.tur}>
                <BlokEtiketi ad={b.ad} uygulanir />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {uygulanmayanlar.length > 0 ? (
        <div className={stiller.ickume}>
          <h4 className={stiller.altBaslik}>{t('yonetim-turler:matris.uygulanmayanlar')}</h4>
          <ul className={stiller.etiketler} role="list">
            {uygulanmayanlar.map((b) => (
              <li key={b.tur}>
                <BlokEtiketi ad={b.ad} uygulanir={false} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
