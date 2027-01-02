import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { GunKutusu } from '../ortak/liste/KuralDegeri';
import { hataMesaji } from '../ortak/model';
import { Bolum } from '../ortak/parcalar';
import { useGorusmeSonucuYaz } from '../sorgular';

/**
 * Yeni adayın ilk arama günü. Günü sistem önerir, kullanıcı değiştirebilir.
 * Görev yalnız kullanıcı kaydedince açılır. Öneri yoksa hiçbir şey çizilmez.
 */
export function IlkAramaOnerisi({
  kod,
  onerilen,
  yazabilir,
  kaydederken,
}: {
  kod: string;
  /** Sunucunun önerdiği iş günü. Aday arandıysa ya da açık görevi varsa boştur. */
  onerilen: string | null;
  yazabilir: boolean;
  /** Kayıt başlarken çalışır. Öneriyi saran satır, öneri bitince de yerinde kalır. */
  kaydederken?: () => void;
}) {
  const { t } = useTranslation();
  const kaydetme = useGorusmeSonucuYaz();
  const [secilen, setSecilen] = useState<string | null>(null);
  const gun = secilen ?? onerilen;
  const kaydedildi = kaydetme.isSuccess;
  if (!yazabilir || (gun === null && !kaydedildi)) return null;
  return (
    <Bolum baslik={t('crm:ilkArama.baslik')}>
      {kaydedildi || gun === null ? null : (
        <>
          <p className={stiller.cumle}>{t('crm:ilkArama.aciklama')}</p>
          <GunKutusu etiket={t('crm:ilkArama.gun')} deger={gun} onDegis={setSecilen} />
          <EylemSatiri>
            <IkincilDugme
              loading={kaydetme.isPending}
              onClick={() => {
                kaydederken?.();
                kaydetme.mutate({ kod, takip_tarihi: gun });
              }}
            >
              {t('crm:ilkArama.kaydet')}
            </IkincilDugme>
          </EylemSatiri>
        </>
      )}
      <IslemDurumu
        sonuc={kaydedildi ? t('crm:ilkArama.kaydedildi') : null}
        hata={kaydetme.error ? (hataMesaji(kaydetme.error) ?? t('crm:durum.islemHatasi')) : null}
      />
    </Bolum>
  );
}
