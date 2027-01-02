import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { TarihMetni } from '@/katalog/TarihMetni';
import { tutar, yuzde } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import type { Firsat } from '../sorgular';
import type { FirsatModeli } from './useFirsat';

/**
 * Fırsatın temel soruları ve cevapları. Her açık fırsat bu soruları cevaplamalıdır.
 * Cevabı olmayan soruda "Henüz yazılmadı" yazar. Eksikleri sunucu ayrıca listeler.
 */
export function FirsatBilgileri({
  model,
  firsat,
  temsilciGoster,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  /** Temsilci kendi bölümünde seçiliyorsa burada ikinci kez yazmaz. */
  temsilciGoster: boolean;
}) {
  const { t } = useTranslation();
  const bilinmiyor = t('crm:firsat.cevap.bilinmiyor');
  let sonuc = t('crm:firsat.cevap.suruyor');
  if (model.kapali === 'kazanildi') sonuc = t('crm:firsat.cevap.kazanildi');
  if (model.kapali === 'kaybedildi') sonuc = t('crm:firsat.cevap.kaybedildi');
  return (
    <Bolum baslik={t('crm:firsat.ozetBasligi')}>
      <Bilgiler
        bilgiler={[
          {
            etiket: t('crm:firsat.soru.musteri'),
            deger: firsat.kurum_kodu ? (
              <Link to={`/crm/kurumlar/${firsat.kurum_kodu}`} className={stiller.kayitBaglantisi}>
                {firsat.kurum_adi}
              </Link>
            ) : (
              bilinmiyor
            ),
          },
          {
            etiket: t('crm:firsat.soru.kisi'),
            deger:
              firsat.kisi_kodu && firsat.kisi_adi ? (
                <Link to={`/crm/kisiler/${firsat.kisi_kodu}`} className={stiller.kayitBaglantisi}>
                  {firsat.kisi_adi}
                </Link>
              ) : (
                bilinmiyor
              ),
          },
          { etiket: t('crm:firsat.soru.ihtiyac'), deger: firsat.ihtiyac ?? bilinmiyor },
          ...(temsilciGoster
            ? [{ etiket: t('crm:firsat.soru.sorumlu'), deger: firsat.sahip_adi }]
            : []),
          { etiket: t('crm:firsat.soru.asama'), deger: firsat.asama_adi },
          { etiket: t('crm:firsat.soru.tutar'), deger: tutar(firsat.tutar) },
          ...(firsat.acik
            ? [{ etiket: t('crm:firsatAkisi.beklenenDeger'), deger: tutar(firsat.beklenen_tutar) }]
            : []),
          { etiket: t('crm:firsat.soru.olasilik'), deger: yuzde(firsat.olasilik) },
          {
            etiket: t('crm:firsatAkisi.kapanis'),
            deger: firsat.beklenen_kapanis ? (
              <TarihMetni deger={firsat.beklenen_kapanis} />
            ) : (
              bilinmiyor
            ),
          },
          {
            etiket: t('crm:firsat.soru.sonGorusme'),
            deger: firsat.son_gorusme ?? t('crm:firsat.cevap.gorusmeYok'),
          },
          {
            etiket: t('crm:firsat.soru.siradaki'),
            deger: model.kabulTeklifi
              ? t('crm:firsat.kabul.is')
              : (firsat.siradaki_is ?? t('crm:firsat.cevap.isYok')),
          },
          // Tutar sorusunun günü yoktur. Görevin günü o işin günü gibi görünmez.
          ...(model.kabulTeklifi
            ? []
            : [
                {
                  etiket: t('crm:firsat.soru.zaman'),
                  deger: firsat.siradaki_is_tarihi ? (
                    <TarihMetni deger={firsat.siradaki_is_tarihi} />
                  ) : (
                    t('crm:firsat.cevap.gunYok')
                  ),
                },
              ]),
          { etiket: t('crm:firsat.soru.sonuc'), deger: sonuc },
          ...(firsat.kayip_nedeni_adi
            ? [{ etiket: t('crm:firsat.soru.kayipNedeni'), deger: firsat.kayip_nedeni_adi }]
            : []),
          // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
          ...firsat.ozel_alanlar.map((alan) => ({ etiket: alan.etiket, deger: alan.deger })),
        ]}
      />
    </Bolum>
  );
}
