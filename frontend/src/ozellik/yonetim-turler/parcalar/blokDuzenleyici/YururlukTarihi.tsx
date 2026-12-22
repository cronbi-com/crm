import { DatePicker } from 'antd';
import trTR from 'antd/es/date-picker/locale/tr_TR';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/tr';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from './BlokDuzenleyici.module.css';

const VERI_BICIMI = 'YYYY-MM-DD';
/** İlk biçim ekranda görünür: "1 Ocak 2027 Cuma". Ötekiler yazarak girişi kolaylaştırır. */
const GORUNUM_BICIMLERI = ['D MMMM YYYY dddd', 'D MMMM YYYY', VERI_BICIMI];

/** Yürürlük tarihi yarından önce olamaz. Bugün tarayıcının tarihidir. Sunucu yine denetler. */
function bugunVeOncesi(gun: Dayjs): boolean {
  return gun.isBefore(dayjs().add(1, 'day').startOf('day'));
}

export interface YururlukTarihiOzellikleri {
  deger: string | null;
  islemde: boolean;
  onKaydet: (tarih: string | null) => Promise<boolean>;
}

/** Taslağın yürürlüğe gireceği günü seçer ve kaydeder. */
export function YururlukTarihi({ deger, islemde, onKaydet }: YururlukTarihiOzellikleri) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [secim, setSecim] = useState<Dayjs | null>(deger ? dayjs(deger, VERI_BICIMI) : null);
  const yeni = secim ? secim.format(VERI_BICIMI) : null;
  return (
    <div className={stiller.alan}>
      <label htmlFor={kimlik} className={stiller.etiket}>
        {t('yonetim-turler:surum.tarihEtiketi')}
      </label>
      <DatePicker
        id={kimlik}
        locale={trTR}
        format={GORUNUM_BICIMLERI}
        value={secim}
        disabledDate={bugunVeOncesi}
        onChange={(tarih) => setSecim(tarih)}
        placeholder={t('yonetim-turler:surum.tarihYerTutucu')}
        className={stiller.tarihSecici}
      />
      <IkincilDugme
        disabled={islemde || yeni === deger}
        loading={islemde}
        className={stiller.dugme}
        onClick={() => void onKaydet(yeni)}
      >
        {t('yonetim-turler:surum.tarihiKaydedin')}
      </IkincilDugme>
    </div>
  );
}
