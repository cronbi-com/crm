import { useTranslation } from 'react-i18next';
import { UZAK_KIP } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from './GirisSayfasi.module.css';
import { AcikKalanHesap } from './parcalar/AcikKalanHesap';
import { AcikOturum } from './parcalar/AcikOturum';
import { GirisFormu } from './parcalar/GirisFormu';
import { OrnekKisiler } from './parcalar/OrnekKisiler';
import { ORNEK_KISI_LISTESI, useGirisModeli } from './useGirisModeli';

/**
 * Giriş sayfası (`/giris`).
 *
 * Kullanıcı e-posta ve parolasını yazar. "Giriş yapın" düğmesine basar.
 * Oturumu kapandığı sayfaya geri döner. Bilgiler yanlışsa ne yapacağını söyleyen bir uyarı görür.
 * Oturum zaten açıksa devam eder ya da çıkış yapar.
 */
export default function GirisSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const m = useGirisModeli();

  function govde() {
    if (m.yukleniyor) return <YukleniyorDurumu />;
    if (m.oturum) {
      return (
        <AcikOturum
          ad={m.oturum.kullanici.ad}
          rolAdi={m.rolAdi}
          devamEt={m.devamEt}
          cikisYap={() => void m.cikisYap()}
          cikiliyor={m.cikiliyor}
          cikisHatasi={m.cikisHatasi}
        />
      );
    }
    return (
      <>
        {m.oturumKapandi ? (
          <BilgiKutusu baslik={t('giris:oturumKapandi.baslik')}>
            {t('giris:oturumKapandi.metin')}
          </BilgiKutusu>
        ) : null}
        {m.cikisDurumu === 'tamam' && !m.hataMetni ? (
          <BilgiKutusu baslik={t('giris:cikisYapildi.baslik')}>
            {t('giris:cikisYapildi.parolaSorulur')}
          </BilgiKutusu>
        ) : null}
        {m.cikisYapildi ? (
          <BilgiKutusu baslik={t('giris:cikisYapildi.baslik')}>
            {UZAK_KIP ? t('giris:frappe.cikisYapildi') : t('giris:cikisYapildi.metin')}
          </BilgiKutusu>
        ) : null}
        {m.hataMetni ? (
          <UyariKutusu baslik={t('giris:hata.baslik')}>{m.hataMetni}</UyariKutusu>
        ) : null}
        {m.cikisDurumu === 'yarim' || m.cikisDurumu === 'baska-hesap' ? (
          <AcikKalanHesap
            durum={m.cikisDurumu}
            cikisiTamamla={m.cikisiTamamla}
            tamamlaniyor={m.cikisTamamlaniyor}
            // Hesabın CRM izni yoksa o hesapla girmek aynı hatayı verir.
            acikHesaplaGir={m.hataMetni ? null : m.keycloakIleGir}
            giriliyor={m.gonderiliyor}
          />
        ) : m.keycloakModu ? (
          <>
            <p className={stiller.metin}>
              {UZAK_KIP ? t('giris:frappe.aciklama') : t('giris:keycloak.aciklama')}
            </p>
            <AnaDugme block loading={m.gonderiliyor} onClick={m.keycloakIleGir}>
              {t('giris:form.girisYapin')}
            </AnaDugme>
          </>
        ) : (
          <GirisFormu gonder={(bilgi) => void m.gonder(bilgi)} gonderiliyor={m.gonderiliyor} />
        )}
      </>
    );
  }

  return (
    <div className={stiller.kok}>
      <SayfaBasligi
        baslik={t(`giris:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`giris:rotalar.${adresKimligi}.soru`)}
      />
      {govde()}
      {ORNEK_KISI_LISTESI && m.ornekKisiler && !m.yukleniyor ? (
        <OrnekKisiler
          kisiler={m.ornekKisiler}
          sec={(kimlik) => void m.ornekKisiyleGir(kimlik)}
          bekleniyor={m.gonderiliyor}
        />
      ) : null}
    </div>
  );
}
