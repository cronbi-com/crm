import { Link } from '@tanstack/react-router';
import { Checkbox } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { PhoneIcon } from '@/tasarim/simge';
import { telefonBaglantisi } from '@/uygulama/bicim';
import type { Gorev } from '../sorgular';
import stiller from './crm.module.css';
import { FormCekmecesi } from './FormCekmecesi';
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

/** Kutunun kimliği. "Geri alın" düğmesi kaybolunca odak bu kutuya döner. */
const kutuKimligi = (kod: string) => `gorev-kutu-${kod}`;

/** Görevin satırdaki işlemleri. Yazamayan kullanıcı yalnız arama düğmesini görür. */
function GorevEylemleri({
  gorev,
  islem,
  ac,
}: {
  gorev: Gorev;
  islem: GorevIslemi;
  ac: (form: { tur: 'duzenle' | 'takip'; gorev: Gorev }) => void;
}) {
  const { t } = useTranslation();
  const ad = gorev.baslik;
  const ara = telefonBaglantisi(gorev.arama_telefonu);
  if (islem.tamamMi(gorev)) {
    if (!islem.geriAlinabilir(gorev)) return null;
    return (
      <div className={stiller.gorevEylemleri}>
        {islem.siradakiOnerilir(gorev) ? (
          <IkincilDugme
            className={stiller.satirDugmesi}
            onClick={() => ac({ tur: 'takip', gorev })}
          >
            {t('crm:gorevler.takip')}
          </IkincilDugme>
        ) : null}
        <IkincilDugme
          className={stiller.satirDugmesi}
          aria-label={t('crm:gorevler.geriAlAdi', { ad })}
          disabled={islem.bekliyorMu(gorev)}
          onClick={() => {
            document.getElementById(kutuKimligi(gorev.kod))?.focus();
            islem.degistir(gorev);
          }}
        >
          {t('crm:gorevler.geriAl')}
        </IkincilDugme>
      </div>
    );
  }
  if (!ara && !islem.yazabilir) return null;
  return (
    <div className={stiller.gorevEylemleri}>
      {islem.yazabilir && gorev.ertelenebilir ? (
        <>
          <IkincilDugme
            className={stiller.satirDugmesi}
            aria-label={t('crm:gorevler.yarinaAdi', { ad })}
            onClick={() => islem.ertele(gorev, 'yarin')}
          >
            {t('crm:gorevler.yarina')}
          </IkincilDugme>
          <IkincilDugme
            className={stiller.satirDugmesi}
            aria-label={t('crm:gorevler.haftayaAdi', { ad })}
            onClick={() => islem.ertele(gorev, 'haftaya')}
          >
            {t('crm:gorevler.haftaya')}
          </IkincilDugme>
        </>
      ) : null}
      {islem.yazabilir ? (
        <IkincilDugme
          className={stiller.satirDugmesi}
          aria-label={t('crm:gorevler.duzenleyinAdi', { ad })}
          onClick={() => ac({ tur: 'duzenle', gorev })}
        >
          {t('crm:gorevler.duzenleyin')}
        </IkincilDugme>
      ) : null}
      {/* Arama düğmesi son sıradadır ve sağda durur. Telefonda başparmağın altındadır. */}
      {ara ? (
        <IkincilDugme
          className={`${stiller.satirDugmesi} ${stiller.araDugmesi}`}
          href={ara}
          icon={<PhoneIcon aria-hidden size="1.25em" />}
          aria-label={t('crm:gorevler.araAdi', { ad: gorev.kayit_adi })}
        >
          {t('crm:gorevler.ara')}
        </IkincilDugme>
      ) : null}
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
}: GorevListesiOzellikleri) {
  const { t } = useTranslation();
  const [form, setForm] = useState<{ tur: 'duzenle' | 'takip'; gorev: Gorev } | null>(null);
  /** Çekmece kapanırken içeriği silinmesin diye son form ayrı durur. */
  const [sonForm, setSonForm] = useState(form);
  if (form && form !== sonForm) setSonForm(form);
  return (
    <>
      <ul className={stiller.gorevler} aria-label={etiket}>
        {gorevler.map((gorev) => {
          const tamam = islem.tamamMi(gorev);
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
                {tamam ? null : (
                  <DurumEtiketi
                    durum={ZAMAN_ETIKETI[gorev.zaman]}
                    metin={zamanAdi(t, gorev.zaman)}
                  />
                )}
                {kayitBaglantisi ? (
                  <Link
                    to={kayitAdresi(gorev.kayit_turu, gorev.kayit_kodu)}
                    className={stiller.kayitBaglantisi}
                  >
                    {t('crm:gorevler.kaydiAcin', { ad: gorev.kayit_adi })}
                  </Link>
                ) : null}
              </div>
              <GorevEylemleri gorev={gorev} islem={islem} ac={setForm} />
            </li>
          );
        })}
      </ul>
      <FormCekmecesi
        acik={form !== null}
        kapat={() => setForm(null)}
        baslik={
          sonForm?.tur === 'takip'
            ? t('crm:gorevler.form.takipBaslik')
            : t('crm:gorevler.form.duzenleBaslik')
        }
        aciklama={sonForm?.tur === 'takip' ? t('crm:gorevler.form.takipAciklama') : undefined}
        form="gorev"
        baslangic={
          sonForm?.tur === 'duzenle'
            ? {
                baslik: sonForm.gorev.baslik,
                bitis_tarihi: sonForm.gorev.bitis_tarihi,
                hatirlatma: sonForm.gorev.hatirlatma,
              }
            : undefined
        }
        gonderEtiketi={
          sonForm?.tur === 'takip' ? t('crm:gorevler.form.ekle') : t('crm:gorevler.form.kaydet')
        }
        gonder={async (alanlar) => {
          if (!form) return;
          await (form.tur === 'takip' ? islem.takipEkle : islem.duzenle)(form.gorev, alanlar);
        }}
      />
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
