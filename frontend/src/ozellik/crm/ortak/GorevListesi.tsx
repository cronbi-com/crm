import { Link } from '@tanstack/react-router';
import { Checkbox } from 'antd';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PhoneIcon } from '@/tasarim/simge';
import { telefonBaglantisi } from '@/uygulama/bicim';
import type { Gorev } from '../sorgular';
import stiller from './crm.module.css';
import { isZamaniCumlesi } from './model';
import { BaslikYazildi } from './parcalar';
import { SatirIslemleri } from './silme/SatirIslemleri';
import { useSilmeYetkisi } from './silme/useSilmeYetkisi';
import { useGorevFormu, type GorevFormIstegi } from './useGorevFormu';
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

/** Kutunun kimliği. "Geri alın" düğmesi kaybolunca odak bu kutuya döner. */
const kutuKimligi = (kod: string) => `gorev-kutu-${kod}`;

/** Görevin satırdaki işlemleri. Yazamayan kullanıcı yalnız arama düğmesini görür. */
function GorevEylemleri({
  gorev,
  islem,
  ac,
  silebilir,
  aramaBasladi,
}: {
  gorev: Gorev;
  islem: GorevIslemi;
  silebilir: boolean;
  ac: (istek: GorevFormIstegi) => void;
  aramaBasladi: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const ad = gorev.baslik;
  const ara = telefonBaglantisi(gorev.arama_telefonu);
  const tamam = islem.tamamMi(gorev);
  // Öteki listelerdeki aynı iki düğme. Biten görev de düzenlenir, sunucu ve pano da böyledir.
  const satirIslemleri =
    islem.yazabilir || silebilir ? (
      <SatirIslemleri
        kayit={{ tur: 'gorevler', kod: gorev.kod, ad, surum: gorev.surum }}
        duzenle={islem.yazabilir ? () => ac({ tur: 'duzenle', gorev }) : null}
      />
    ) : null;
  if (tamam) {
    if (!islem.geriAlinabilir(gorev)) {
      return satirIslemleri ? <div className={stiller.gorevEylemleri}>{satirIslemleri}</div> : null;
    }
    return (
      <div className={stiller.gorevEylemleri}>
        <EylemSatiri>
          {islem.siradakiOnerilir(gorev) ? (
            <IkincilDugme onClick={() => ac({ tur: 'takip', gorev })}>
              {t('crm:gorevler.takip')}
            </IkincilDugme>
          ) : null}
          <IkincilDugme
            aria-label={t('crm:gorevler.geriAlAdi', { ad })}
            disabled={islem.bekliyorMu(gorev)}
            onClick={() => {
              document.getElementById(kutuKimligi(gorev.kod))?.focus();
              islem.degistir(gorev);
            }}
          >
            {t('crm:gorevler.geriAl')}
          </IkincilDugme>
        </EylemSatiri>
        {satirIslemleri}
      </div>
    );
  }
  if (!ara && !islem.yazabilir && !silebilir) return null;
  const ertelenir = islem.yazabilir && gorev.ertelenebilir;
  return (
    <div className={stiller.gorevEylemleri}>
      <EylemSatiri>
        {ara ? (
          <IkincilDugme
            href={ara}
            {...(aramaBasladi ? { onClick: aramaBasladi } : {})}
            icon={<PhoneIcon aria-hidden size="1.25em" />}
            aria-label={t('crm:gorevler.araAdi', { ad: gorev.kayit_adi })}
          >
            {t('crm:gorevler.ara')}
          </IkincilDugme>
        ) : null}
        {ertelenir ? (
          <IkincilDugme
            aria-label={t('crm:gorevler.yarinaAdi', { ad })}
            onClick={() => islem.ertele(gorev, 'yarin')}
          >
            {t('crm:gorevler.yarina')}
          </IkincilDugme>
        ) : null}
        {ertelenir ? (
          <IkincilDugme
            aria-label={t('crm:gorevler.haftayaAdi', { ad })}
            onClick={() => islem.ertele(gorev, 'haftaya')}
          >
            {t('crm:gorevler.haftaya')}
          </IkincilDugme>
        ) : null}
      </EylemSatiri>
      {satirIslemleri}
    </div>
  );
}

export interface GorevListesiOzellikleri {
  gorevler: readonly Gorev[];
  islem: GorevIslemi;
  /** Doğruysa her görev bağlı olduğu kaydın bağlantısını gösterir. */
  kayitBaglantisi?: boolean;
  /** Listenin erişilebilir adı. */
  etiket: string;
  /** Formu sayfa tutuyorsa onu açan işlev. Verilmezse liste kendi formunu çizer. */
  formAc?: (istek: GorevFormIstegi) => void;
  /** Kişi satırdan arayınca çalışır. Bağlantıyı engellemez. */
  aramaBasladi?: (() => void) | undefined;
}

/**
 * Görev listesi. Her görev bir onay kutusudur. Kutunun etiketi görevin cümlesidir.
 * Kutu işaretlenince görev tamamlanır ve işaret hemen görünür. İşaret kalkınca görev yeniden açılır.
 * Aynı görevin isteği sürerken ikinci istek gönderilmez. Hata olursa kutu eski değerine döner.
 * Satırdan müşteri aranır, görev ertelenir ve düzenlenir. Kaydın son görevi bitince satır yeni görev önerir.
 * Kullanıcı kayda yazamıyorsa kutu çizilmez. Görev yalnız cümle olarak okunur.
 */
export function GorevListesi({
  gorevler,
  islem,
  kayitBaglantisi = false,
  etiket,
  formAc,
  aramaBasladi,
}: GorevListesiOzellikleri) {
  const { t } = useTranslation();
  const silebilir = useSilmeYetkisi('gorevler');
  const kendiFormu = useGorevFormu(islem, gorevler);
  // Liste bir yüzeyin içindeyse kendi yüzeyini çizmez.
  const yuzeyde = use(BaslikYazildi);
  return (
    <>
      <ul className={stiller.gorevler} aria-label={etiket} data-yuzeyde={yuzeyde || undefined}>
        {gorevler.map((gorev) => {
          const tamam = islem.tamamMi(gorev);
          const metin = (
            <span className={stiller.gorevMetni}>
              <span className={stiller.gorevBasligi}>{gorev.baslik}</span>
              {/* Cümle gecikmeyi söyler. Aynı bilgi ayrıca etiketle yazılmaz. */}
              <span
                className={
                  !tamam && gorev.zaman === 'gecikti' ? stiller.gorevGecikti : stiller.ikincilCumle
                }
              >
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
                  id={kutuKimligi(gorev.kod)}
                  aria-busy={islem.bekliyorMu(gorev)}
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
                <p
                  className={stiller.ikincilCumle}
                  data-takvimde={gorev.takvimde ? 'evet' : 'hayir'}
                >
                  {gorev.takvim_cumlesi}
                </p>
              ) : null}
              <div className={stiller.gorevAlti}>
                {kayitBaglantisi ? (
                  <Link
                    to={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
                    className={stiller.kayitBaglantisi}
                  >
                    {t('crm:gorevler.kaydiAcin', { ad: gorev.kayit_adi })}
                  </Link>
                ) : null}
              </div>
              <GorevEylemleri
                gorev={gorev}
                islem={islem}
                ac={formAc ?? kendiFormu.ac}
                silebilir={silebilir}
                aramaBasladi={aramaBasladi}
              />
            </li>
          );
        })}
      </ul>
      {formAc ? null : kendiFormu.pencere}
    </>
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
