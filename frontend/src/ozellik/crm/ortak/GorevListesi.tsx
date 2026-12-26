import { Link } from '@tanstack/react-router';
import { Checkbox } from 'antd';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import type { Gorev } from '../sorgular';
import stiller from './crm.module.css';
import { KartEylemleri } from './kart/KartEylemleri';
import { isZamaniCumlesi, zamanAdi, ZAMAN_ETIKETI } from './model';
import type { GorevIslemi } from './useGorevIslemi';

/** Görevin bağlı olduğu kaydın adresi. */
export function kayitAdresi(tur: Gorev['kayit_turu'], kod: string): string {
  switch (tur) {
    case 'aday':
      return `/crm/adaylar/${kod}`;
    case 'firsat':
      return `/crm/firsatlar/${kod}`;
    case 'kisi':
      return `/crm/kisiler/${kod}`;
    case 'kurum':
      return `/crm/kurumlar/${kod}`;
    case 'talep':
      return `/crm/destek/${kod}`;
  }
}

export interface GorevListesiOzellikleri {
  gorevler: readonly Gorev[];
  islem: GorevIslemi;
  /** Doğruysa her görev bağlı olduğu kaydın bağlantısını gösterir. */
  kayitBaglantisi?: boolean;
  /** Listenin erişilebilir adı. */
  etiket: string;
}

/**
 * Görev listesi. Her görev bir onay kutusudur. Kutunun etiketi görevin cümlesidir.
 * Kutu işaretlenince görev tamamlanır ve işaret hemen görünür. İstek sürerken ikinci istek
 * gönderilmez. İstek hata verirse kutu sunucudaki değere geri döner.
 * Kullanıcı kayda yazamıyorsa kutu çizilmez. Görev yalnız cümle olarak okunur.
 */
export function GorevListesi({
  gorevler,
  islem,
  kayitBaglantisi = false,
  etiket,
}: GorevListesiOzellikleri) {
  const { t } = useTranslation();
  return (
    <ul className={stiller.gorevler} aria-label={etiket}>
      {gorevler.map((gorev) => {
        const tamam = islem.tamamMi(gorev);
        const bekliyor = islem.bekleyenKod !== null;
        const metin = (
          <span className={stiller.gorevMetni}>
            <span className={stiller.gorevBasligi}>{gorev.baslik}</span>
            <span className={stiller.ikincilCumle}>
              {tamam
                ? t('crm:gorevler.tamamlandiEtiketi')
                : isZamaniCumlesi(t, gorev.zaman, gorev.bitis_tarihi)}
            </span>
          </span>
        );
        return (
          <li key={gorev.kod} className={stiller.gorev} data-kod={gorev.kod}>
            {islem.yazabilir ? (
              <Checkbox
                className={stiller.gorevKutusu}
                checked={tamam}
                disabled={bekliyor && islem.bekleyenKod !== gorev.kod}
                aria-busy={islem.bekleyenKod === gorev.kod}
                onChange={() => islem.degistir(gorev)}
              >
                {metin}
              </Checkbox>
            ) : (
              // Yazamayan kullanıcı görevi yalnız okur. Onay kutusu çizilmez.
              metin
            )}
            {/* Sorumlunun bağlı takvimi varsa sunucu görevin yazılıp yazılmadığını cümleyle söyler. */}
            {gorev.takvim_cumlesi ? (
              <p className={stiller.ikincilCumle} data-takvimde={gorev.takvimde ? 'evet' : 'hayir'}>
                {gorev.takvim_cumlesi}
              </p>
            ) : null}
            <div className={stiller.gorevAlti}>
              {tamam ? null : (
                <DurumEtiketi durum={ZAMAN_ETIKETI[gorev.zaman]} metin={zamanAdi(t, gorev.zaman)} />
              )}
              {kayitBaglantisi ? (
                <Link
                  to={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
                  className={stiller.kayitBaglantisi}
                >
                  {t('crm:gorevler.kaydiAcin', { ad: gorev.kayit_adi })}
                </Link>
              ) : null}
              {tamam ? null : <KartEylemleri ad={gorev.baslik} telefon={gorev.arama_telefonu} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** İşlemin sonucunu yazan sessiz satır. Ekran okuyucu satırı kendiliğinden okur. */
export function IslemDurumu({ sonuc, hata }: { sonuc: string | null; hata: string | null }) {
  return (
    <>
      <p className={stiller.durumSatiri} role="status">
        {sonuc ?? ''}
      </p>
      {hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {hata}
        </p>
      ) : null}
    </>
  );
}
