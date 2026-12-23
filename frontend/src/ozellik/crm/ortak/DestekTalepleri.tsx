import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi } from '@/baglanti/kip';
import { talepKarti } from '../destek/model';
import { TalepKartiGorunumu } from '../destek/TalepKartiGorunumu';
import type { KayitTuru, Talep } from '../sorgular';
import stiller from './crm.module.css';
import { Bolum } from './parcalar';
import { useIzinler } from './useIzinler';

/**
 * Kaydın "Destek talepleri" bölümü. Aday, fırsat, kişi ve kurum sayfası aynı bölümü kullanır.
 * Talepleri sunucu verir: kayda bağlı olanlar ve müşterinin e-postasıyla açılanlar.
 * Sunucuda destek kurulu değilse alan gelmez. O zaman bölüm çizilmez.
 */
export function DestekTalepleri({
  talepler,
  kayitTuru,
  kayitKodu,
}: {
  talepler: readonly Talep[] | undefined;
  kayitTuru: KayitTuru;
  kayitKodu: string;
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  if (talepler === undefined || !adresEtkinMi('crm-destek')) return null;
  return (
    <Bolum baslik={t('crm:destek.bolum.baslik')}>
      {talepler.length === 0 ? (
        <p className={stiller.ikincilCumle}>{t('crm:destek.bolum.bos')}</p>
      ) : (
        <ul className={stiller.liste} aria-label={t('crm:destek.bolum.baslik')}>
          {talepler.map((talep) => (
            <TalepKartiGorunumu key={talep.kod} kart={talepKarti(t, talep)} />
          ))}
        </ul>
      )}
      {/* Yeni talep formu bu kayda bağlı açılır. Yazamayan kullanıcı bağlantıyı görmez. */}
      {izin.yazabilir ? (
        <Link
          to="/crm/destek/yeni"
          search={{ [kayitTuru]: kayitKodu }}
          className={stiller.kayitBaglantisi}
        >
          {t('crm:destek.bolum.ac')}
        </Link>
      ) : null}
    </Bolum>
  );
}
