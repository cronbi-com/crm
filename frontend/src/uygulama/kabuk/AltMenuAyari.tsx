import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import type { MenuEkrani } from '@/baglanti/api/menuTercihi';
import type { AltMenu } from './gezinme';
import stiller from './AltMenuAyari.module.css';
import { useAltMenuAyari } from './useAltMenuAyari';

/** Ayar açılınca odak açıklamaya geçer. Ekran okuyucu yeni içeriği baştan okur. */
function odakVer(oge: HTMLElement | null) {
  oge?.focus();
}

/** Kullanıcı telefon alt menüsünün 2. ve 3. yerini burada seçer. "Daha fazla" çekmecesinde açılır. */
export function AltMenuAyari({ altMenu, geri }: { altMenu: AltMenu; geri: () => void }) {
  const { t } = useTranslation();
  const { secim, sec, kaydet, kaydediliyor, kaydedildi, hata } = useAltMenuAyari(altMenu);
  const secenekler = altMenu.secenekler.map((o) => ({ value: o.kimlik, label: o.etiket }));

  return (
    <div className={stiller.kok}>
      <IkincilDugme block onClick={geri}>
        {t('ortak:altMenu.geri')}
      </IkincilDugme>
      <p ref={odakVer} tabIndex={-1} className={stiller.aciklama}>
        {t('ortak:altMenu.aciklama')}
      </p>
      <MarkaliSecim
        etiket={t('ortak:altMenu.ikinciYer')}
        value={secim[0]}
        options={secenekler}
        onChange={(ekran) => sec(0, ekran as MenuEkrani)}
      />
      <MarkaliSecim
        etiket={t('ortak:altMenu.ucuncuYer')}
        value={secim[1]}
        options={secenekler}
        onChange={(ekran) => sec(1, ekran as MenuEkrani)}
      />
      <p className={stiller.aciklama}>{t('ortak:altMenu.yerDegisir')}</p>
      {/* Sonuç ve ana düğme altta sabit durur. Kısa ekranda da kaydırmadan görünür. */}
      <div className={stiller.altAlan}>
        <p role="status" className={stiller.durum}>
          {kaydedildi ? t('ortak:altMenu.kaydedildi') : ''}
        </p>
        {hata ? (
          <p role="alert" className={stiller.hata}>
            {hata}
          </p>
        ) : null}
        <AnaDugme block loading={kaydediliyor} onClick={kaydet}>
          {t('ortak:altMenu.kaydedin')}
        </AnaDugme>
      </div>
    </div>
  );
}
