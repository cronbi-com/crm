import { DatePicker, Input, InputNumber } from 'antd';
import trTR from 'antd/es/date-picker/locale/tr_TR';
import dayjs from 'dayjs';
import 'dayjs/locale/tr';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  degersizMi,
  DONEMLER,
  GUN_EN_COK,
  METIN_EN_UZUN,
  type Islem,
  type ListeAlani,
} from '@/baglanti/api/crmListeIslemleri';
import { MarkaliCokluSecim, MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { sayiyiOku } from '@/uygulama/bicim';
import { donemAdi } from './cumleler';
import stiller from './liste.module.css';

const GUN_BICIMI = 'YYYY-MM-DD';
/** İlk biçim ekranda görünür. Ötekiler elle yazılan günü okur. Kitaplık Türkçe ay adını okumaz. */
const GUN_GORUNUMU = ['D MMMM YYYY dddd', 'DD.MM.YYYY', 'D.M.YYYY', GUN_BICIMI];

function Alan({ etiket, children }: { etiket: string; children: (kimlik: string) => ReactNode }) {
  const kimlik = useId();
  return (
    <div className={stiller.alan}>
      <label htmlFor={kimlik} className={stiller.gizli}>
        {etiket}
      </label>
      {children(kimlik)}
    </div>
  );
}

/** Hatalı kutu, altındaki hata cümlesine bağlanır. */
const hataBagi = (hataKimligi: string | undefined) =>
  hataKimligi ? { 'aria-invalid': true, 'aria-describedby': hataKimligi } : {};

const BICIM = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 });
const binlikle = (x: number | string | undefined) =>
  x === undefined || x === '' || Number.isNaN(Number(x)) ? '' : BICIM.format(Number(x));

export function SayiKutusu({
  etiket,
  birim,
  yazili = false,
  deger,
  hataKimligi,
  onDegis,
}: {
  etiket: string;
  /** Doğruysa etiket kutunun içinde hep yazar. İki kutu yan yanaysa karışmazlar. */
  yazili?: boolean;
  birim?: 'tl' | 'gun' | undefined;
  deger: unknown;
  hataKimligi?: string | undefined;
  onDegis: (yeni: number | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <Alan etiket={etiket}>
      {(kimlik) => (
        <InputNumber<number>
          id={kimlik}
          {...hataBagi(hataKimligi)}
          className={stiller.kontrol}
          controls={false}
          decimalSeparator=","
          parser={(metin) => sayiyiOku(metin) as unknown as number}
          formatter={(x, { userTyping, input }) => (userTyping ? input : binlikle(x))}
          {...(yazili ? { prefix: etiket } : { placeholder: etiket })}
          inputMode={birim === 'gun' ? 'numeric' : 'decimal'}
          {...(birim === 'gun' ? { min: 1, max: GUN_EN_COK, precision: 0 } : {})}
          suffix={
            birim === 'tl'
              ? t('crm:filtre.birim.tl')
              : birim === 'gun'
                ? t('crm:filtre.birim.gun')
                : undefined
          }
          value={typeof deger === 'number' ? deger : null}
          onChange={onDegis}
        />
      )}
    </Alan>
  );
}

export function GunKutusu({
  etiket,
  deger,
  hataKimligi,
  onDegis,
}: {
  etiket: string;
  deger: unknown;
  hataKimligi?: string | undefined;
  onDegis: (yeni: string | null) => void;
}) {
  return (
    <Alan etiket={etiket}>
      {(kimlik) => (
        <DatePicker
          id={kimlik}
          {...hataBagi(hataKimligi)}
          locale={trTR}
          format={GUN_GORUNUMU}
          placeholder={etiket}
          className={stiller.kontrol}
          value={typeof deger === 'string' && deger !== '' ? dayjs(deger, GUN_BICIMI) : null}
          onChange={(gun) => onDegis(gun ? gun.format(GUN_BICIMI) : null)}
        />
      )}
    </Alan>
  );
}

/** Koşulun değer kutusu. Kutuyu alanın türü ve koşul seçer. Değer istemeyen koşulda kutu yoktur. */
export function KuralDegeri({
  alan,
  islem,
  deger,
  hataKimligi,
  onDegis,
}: {
  alan: ListeAlani;
  islem: Islem;
  deger: unknown;
  /** Kutunun altındaki hata cümlesinin kimliği. Hata yoksa verilmez. */
  hataKimligi?: string;
  onDegis: (yeni: unknown) => void;
}) {
  const { t } = useTranslation();
  if (degersizMi(islem)) return null;

  const hata = hataBagi(hataKimligi);
  const cift: unknown[] = Array.isArray(deger) ? deger : [];
  const ciftYaz = (sira: 0 | 1, x: unknown) =>
    onDegis(sira === 0 ? [x, cift[1] ?? null] : [cift[0] ?? null, x]);

  const sayiKutusu = (
    etiket: string,
    x: unknown,
    yaz: (yeni: number | null) => void,
    birim: 'tl' | 'gun' | undefined = alan.tur === 'tutar' ? 'tl' : undefined,
  ) => (
    <SayiKutusu etiket={etiket} birim={birim} deger={x} hataKimligi={hataKimligi} onDegis={yaz} />
  );
  const gunKutusu = (etiket: string, x: unknown, yaz: (yeni: string | null) => void) => (
    <GunKutusu etiket={etiket} deger={x} hataKimligi={hataKimligi} onDegis={yaz} />
  );

  switch (alan.tur) {
    case 'metin':
      return (
        <Alan etiket={t('crm:filtre.deger')}>
          {(kimlik) => (
            <Input
              id={kimlik}
              {...hata}
              className={stiller.kontrol}
              placeholder={t('crm:filtre.deger')}
              maxLength={METIN_EN_UZUN}
              autoComplete="off"
              value={typeof deger === 'string' ? deger : ''}
              onChange={(olay) => onDegis(olay.target.value)}
            />
          )}
        </Alan>
      );
    case 'sayi':
    case 'tutar':
      return islem === 'arasinda' ? (
        <div className={stiller.cift}>
          {sayiKutusu(t('crm:filtre.enAz'), cift[0], (x) => ciftYaz(0, x))}
          {sayiKutusu(t('crm:filtre.enCok'), cift[1], (x) => ciftYaz(1, x))}
        </div>
      ) : (
        sayiKutusu(t('crm:filtre.deger'), deger, onDegis)
      );
    case 'tarih':
      if (islem === 'donem') {
        return (
          <MarkaliSecim
            etiket={t('crm:filtre.donemEtiketi')}
            gizliEtiket
            {...hata}
            placeholder={t('crm:filtre.secin')}
            value={typeof deger === 'string' ? deger : undefined}
            options={DONEMLER.map((d) => ({ value: d, label: donemAdi(t, d) }))}
            onChange={onDegis}
          />
        );
      }
      if (islem === 'arasinda') {
        return (
          <div className={stiller.cift} data-tur="tarih">
            {gunKutusu(t('crm:filtre.ilkGun'), cift[0], (x) => ciftYaz(0, x))}
            {gunKutusu(t('crm:filtre.sonGun'), cift[1], (x) => ciftYaz(1, x))}
          </div>
        );
      }
      return islem === 'son-gun' || islem === 'gelecek-gun'
        ? sayiKutusu(t('crm:filtre.gunSayisi'), deger, onDegis, 'gun')
        : gunKutusu(t('crm:filtre.gun'), deger, onDegis);
    case 'secim': {
      const secili = Array.isArray(deger) ? (deger as string[]) : [];
      // Listeden kalkmış seçim kaybolmaz. Kullanıcı onu görür ve kaldırabilir.
      const kalkanlar = secili.filter((kod) => !alan.secenekler.some((s) => s.kod === kod));
      return (
        <MarkaliCokluSecim
          etiket={t('crm:filtre.secenekler')}
          gizliEtiket
          placeholder={t('crm:filtre.secin')}
          value={secili}
          options={[
            ...alan.secenekler.map((s) => ({ value: s.kod, label: s.ad })),
            ...kalkanlar.map((kod) => ({ value: kod, label: kod })),
          ]}
          onChange={(yeni) => onDegis(yeni)}
          {...(hataKimligi ? { 'aria-describedby': hataKimligi } : {})}
        />
      );
    }
    case 'evet-hayir':
      return (
        <SekmeGrubu<string>
          aria-label={t('crm:filtre.deger')}
          blok
          value={deger === false ? 'hayir' : 'evet'}
          options={[
            { value: 'evet', label: t('crm:filtre.evet') },
            { value: 'hayir', label: t('crm:filtre.hayir') },
          ]}
          onChange={(x) => onDegis(x === 'evet')}
        />
      );
  }
}
