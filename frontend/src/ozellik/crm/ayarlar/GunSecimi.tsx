import { DatePicker } from 'antd';
import trTR from 'antd/es/date-picker/locale/tr_TR';
import dayjs from 'dayjs';
import 'dayjs/locale/tr';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { TAKVIM } from '@/katalog/takvim';
import stiller from './GunSecimi.module.css';

const GUN_BICIMI = 'YYYY-MM-DD';
/** İlk biçim ekranda görünür. Ötekiler elle yazılan günü okur. */
const GUN_GORUNUMU = ['D MMMM YYYY dddd', 'DD.MM.YYYY', 'D.M.YYYY', GUN_BICIMI];

export interface GunSecimiOzellikleri {
  /** Kutunun üstünde yazan ad. Örnek: "İlk gün". */
  etiket: string;
  /** Seçili gün: `2026-11-18`. Seçilmediyse `null`. */
  gun: string | null;
  onSec: (gun: string | null) => void;
  /** Doğruysa geçmiş gün seçilemez. */
  bugundenSonra?: boolean;
}

/** Süzgeç satırının gün kutusu. Adı kutunun üstünde yazar. Böylece iki kutu birbirine karışmaz. */
export function GunSecimi({ etiket, gun, onSec, bugundenSonra = false }: GunSecimiOzellikleri) {
  const { t } = useTranslation();
  const kimlik = useId();
  const secili = gun ? dayjs(gun, GUN_BICIMI) : null;
  return (
    <div className={stiller.alan}>
      <label htmlFor={kimlik} className={stiller.etiket}>
        {etiket}
      </label>
      <DatePicker
        id={kimlik}
        locale={trTR}
        format={GUN_GORUNUMU}
        placeholder={t('crm:denetim.gunSecin')}
        className={stiller.kutu}
        {...TAKVIM}
        disabledDate={bugundenSonra ? (x) => x.isBefore(dayjs(), 'day') : undefined}
        value={secili?.isValid() ? secili : null}
        onChange={(yeni) => onSec(yeni ? yeni.format(GUN_BICIMI) : null)}
      />
    </div>
  );
}
