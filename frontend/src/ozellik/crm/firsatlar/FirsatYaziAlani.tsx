import { Checkbox, Input } from 'antd';
import { useId, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import stiller from '../ortak/adimli/AdimParcalari.module.css';
import crm from '../ortak/crm.module.css';
import { GORUSME_EN_UZUN, NOT_EN_UZUN, type FirsatYazisi } from './useFirsatYazisi';

/** "Not" adımının yazı alanı. Etiket ne kaydedileceğini söyler: telefon görüşmesi ya da düz not. */
export function FirsatYaziAlani({ yazi, kaydet }: { yazi: FirsatYazisi; kaydet: () => void }) {
  const { t } = useTranslation();
  const alanKimligi = useId();
  const ipucuKimligi = useId();
  const gorusme = yazi.tur === 'gorusme';

  /** Enter alt satıra geçer. Ctrl ya da Cmd ile Enter kaydeder. Aday sayfasının kuralı da budur. */
  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(olay.ctrlKey || olay.metaKey) || olay.nativeEvent.isComposing) return;
    olay.preventDefault();
    kaydet();
  }

  return (
    <div className={stiller.alan}>
      <label htmlFor={alanKimligi} className={stiller.etiket}>
        {t(gorusme ? 'crm:firsatAkisi.gorusmeEtiketi' : 'crm:notlar.yazEtiketi')}
      </label>
      <Input.TextArea
        id={alanKimligi}
        value={yazi.taslak}
        onChange={(olay) => yazi.yaz(olay.target.value)}
        onPressEnter={tusaBasildi}
        placeholder={t('crm:gorusmeSonucu.notYerTutucu')}
        autoSize={{ minRows: 2, maxRows: 8 }}
        maxLength={gorusme ? GORUSME_EN_UZUN : NOT_EN_UZUN}
        aria-describedby={ipucuKimligi}
      />
      <p id={ipucuKimligi} className={crm.gizli}>
        {t('crm:gorusmeSonucu.notIpucu')}
      </p>
      {yazi.aramaBekler ? (
        <Checkbox
          className={stiller.kutu}
          checked={yazi.gorusemedi}
          onChange={(olay) => yazi.gorusemediSec(olay.target.checked)}
        >
          {t('crm:firsatAkisi.gorusemedim')}
        </Checkbox>
      ) : null}
    </div>
  );
}
