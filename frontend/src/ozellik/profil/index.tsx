import { createElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYuva } from '@/uygulama/yuvalar';
import { profilAi } from './ai';
import { Bolum } from './parcalar/Bolum';
import { CihazlarBolumu } from './parcalar/CihazlarBolumu';
import { KisiBilgileri } from './parcalar/KisiBilgileri';
import { rolAdi } from './parcalar/metinler';
import { OrtakBolumu } from './parcalar/OrtakBolumu';
import { ParolaBolumu } from './parcalar/ParolaBolumu';
import stiller from './profil.module.css';
import { useHesabim } from './useHesabim';

/**
 * "Hesabım" sayfası. Her rol kendi bilgilerini, parolasını ve açık cihazlarını burada yönetir.
 * İş ortağı ayrıca türünün bilgilerini ve vergi profilini görür.
 */
export default function ProfilSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const { hesap, hata, yenidenDene, anaUygulamada, kisi, parola, digerCihazlar } = useHesabim();
  // "Çıkış yapın" düğmesi giriş özelliğinindir. Menüdekiyle aynı düğme yuvadan gelir.
  const Cikis = useYuva('cikis');

  // Bilgiler okunamasa da kişi hesabından çıkabilmelidir.
  const cikisBolumu =
    Cikis && !anaUygulamada ? (
      <Bolum baslik={t('profil:cikis.baslik')}>
        <p className={stiller.metin}>{t('profil:cikis.aciklama')}</p>
        <div className={stiller.cikis}>{createElement(Cikis)}</div>
      </Bolum>
    ) : null;

  let icerik: ReactNode;
  if (hesap) {
    icerik = (
      <>
        <CevapBolumu ai={profilAi(t('profil:ai.ozet'))}>
          <p>{t('profil:cevap.giris', { ad: `${hesap.ad} ${hesap.soyad}`.trim() })}</p>
          <p>{t('profil:cevap.rol', { rol: rolAdi(hesap.rol, t) })}</p>
        </CevapBolumu>
        <KisiBilgileri hesap={hesap} kayit={kisi} saltOkunur={anaUygulamada} />
        {hesap.ortak_kodu ? <OrtakBolumu /> : null}
        {anaUygulamada ? null : (
          <>
            <ParolaBolumu hesap={hesap} kayit={parola} />
            <CihazlarBolumu kapatma={digerCihazlar} />
            {cikisBolumu}
          </>
        )}
      </>
    );
  } else if (hata) {
    icerik = (
      <>
        <HataDurumu
          baslik={t('profil:hata.baslik')}
          aciklama={t('profil:hata.aciklama')}
          tekrarDene={yenidenDene}
        />
        {cikisBolumu}
      </>
    );
  } else {
    icerik = <YukleniyorDurumu metin={t('profil:yukleniyor')} />;
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`profil:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`profil:rotalar.${adresKimligi}.soru`)}
      />
      {icerik}
    </div>
  );
}
