import { Input } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { Not } from '../../sorgular';
import crm from '../crm.module.css';
import { hataMesaji } from '../model';
import { useAcilisKaydi } from '../useAcilisKaydi';
import stiller from './silme.module.css';
import { useNotDuzelt } from './sorgular';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

/** Notu yerinde düzeltme. Notun yazısı yazı alanına döner. Hata olursa yazılanlar durur. */
export function NotDuzenle({ not, bitti }: { not: Not; bitti: (kaydedildi: boolean) => void }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const duzeltme = useNotDuzelt(not.kod);
  const alan = useRef<HTMLDivElement>(null);
  const [metin, setMetin] = useState(not.metin);
  const [hata, setHata] = useState<string | null>(null);
  const acilis = useAcilisKaydi(true, {
    degerler: { metin: not.metin },
    surum: not.surum ?? '',
  });
  /** Başkasının yazdığı yeni yazı. Kullanıcı isteyince kutunun üstünde görünür. */
  const [yeniYazi, setYeniYazi] = useState<string | null>(null);
  if (acilis.yeni) {
    acilis.dayandir(acilis.yeni, {
      degerler: acilis.yeni.degerler,
      cakisan: ['metin'],
      yenilenen: [],
    });
    setYeniYazi(not.metin);
  }

  useEffect(() => {
    const kutu = alan.current?.querySelector('textarea');
    kutu?.focus();
    kutu?.setSelectionRange(kutu.value.length, kutu.value.length);
  }, []);

  async function kaydet() {
    if (duzeltme.isPending) return;
    const yeni = metin.trim();
    if (yeni === '') {
      setHata(t('crm:notlar.once'));
      return;
    }
    if (yeni === acilis.taban?.metin) {
      bitti(false);
      return;
    }
    setHata(null);
    try {
      await duzeltme.mutateAsync({ metin: yeni, surum: acilis.surum });
      bitti(true);
    } catch (h) {
      if (!acilis.eskidiMi(h)) setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    }
  }

  return (
    <div ref={alan} className={stiller.notFormu}>
      {yeniYazi !== null ? (
        <div role="status" className={crm.cumleler}>
          <p className={crm.cumle}>{t('crm:notlar.yeniYazi', { metin: yeniYazi })}</p>
          <p className={crm.ikincilCumle}>{t('crm:notlar.yeniSonra')}</p>
        </div>
      ) : null}
      <label htmlFor={kimlik} className={crm.gizli}>
        {t('crm:notlar.metinEtiketi')}
      </label>
      <Input.TextArea
        id={kimlik}
        value={metin}
        onChange={(olay) => setMetin(olay.target.value)}
        autoSize={{ minRows: 2, maxRows: 8 }}
        maxLength={NOT_EN_UZUN}
        disabled={duzeltme.isPending}
        aria-invalid={hata !== null}
      />
      {acilis.eskidi ? (
        <p role="alert" className={crm.hataSatiri}>
          {acilis.okunamadi ? t('crm:islem.yeniOkunamadi') : t('crm:notlar.eskidi')}
        </p>
      ) : null}
      {hata ? (
        <p role="alert" className={crm.hataSatiri}>
          {hata}
        </p>
      ) : null}
      <EylemSatiri>
        {acilis.eskidi ? (
          <IkincilDugme
            loading={acilis.okunuyor}
            onClick={() => {
              // Basılan düğme kaybolur. Odak yazı kutusunda kalır.
              alan.current?.querySelector('textarea')?.focus();
              void acilis.getir();
            }}
          >
            {t('crm:notlar.yeniGetir')}
          </IkincilDugme>
        ) : (
          <IkincilDugme
            aria-label={t('crm:notlar.duzeltKaydet')}
            loading={duzeltme.isPending}
            onClick={() => void kaydet()}
          >
            {t('crm:notlar.kaydet')}
          </IkincilDugme>
        )}
        <IkincilDugme disabled={duzeltme.isPending} onClick={() => bitti(false)}>
          {t('crm:silme.vazgec')}
        </IkincilDugme>
      </EylemSatiri>
    </div>
  );
}
