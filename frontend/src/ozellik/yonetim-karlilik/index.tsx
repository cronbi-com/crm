import KarlilikSayfasi from './KarlilikSayfasi';

/** Karlılık özelliği tek adresi çizer: `yonetim-karlilik`. */
export default function YonetimKarlilikSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return <KarlilikSayfasi adresKimligi={adresKimligi} />;
}
