import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HucreBaglantisi } from '@/katalog/VeriGorunumu/HucreBaglantisi';
import { TarihMetni } from '@/katalog/TarihMetni';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import type { Aday } from '../sorgular';
import stiller from './AdayBilgileri.module.css';

/** Adayın nereden geldiği. */
export function kaynakAdi(t: TFunction, kaynak: Aday['kaynak']): string {
  switch (kaynak) {
    case 'web-formu':
      return t('crm:kaynak.webFormu');
    case 'tavsiye':
      return t('crm:kaynak.tavsiye');
    case 'fuar':
      return t('crm:kaynak.fuar');
    case 'telefon':
      return t('crm:kaynak.telefon');
    case 'diger':
      return t('crm:kaynak.diger');
  }
}

/**
 * Adayın bilgileri. Her bilgi tek satırdır: solda adı, sağda değeri.
 * Kurum ve ihtiyaç sayfanın üstündeki kartta yazar, burada tekrarlanmaz.
 * Boş bilgi satır açmaz. Eksik bilgilerin adı en altta tek cümlede yazar.
 */
export function AdayBilgileri({
  aday,
  telefon,
  eposta,
  temsilciGoster,
  aramaBasladi,
}: {
  aday: Aday;
  /** `tel:` bağlantısı. `null` ise değer düz yazı kalır. */
  telefon: string | null;
  /** CRM'in e-posta sayfası ya da `mailto:` bağlantısı. `null` ise değer düz yazı kalır. */
  eposta: string | null;
  /** Satış temsilcisi ayrı bir seçim kutusunda duruyorsa yanlıştır. */
  temsilciGoster: boolean;
  /** Kişi numaraya basınca çalışır. Bağlantıyı engellemez. */
  aramaBasladi?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const bagla = (adres: string | null, yazi: string, tiklandi?: () => void): ReactNode =>
    adres === null ? (
      yazi
    ) : (
      <HucreBaglantisi adres={adres} className={stiller.baglanti} tiklandi={tiklandi}>
        {yazi}
      </HucreBaglantisi>
    );
  const satirlar: { kimlik?: string; etiket: string; deger: ReactNode }[] = [
    ...(aday.telefon
      ? [{ etiket: t('crm:alan.telefon'), deger: bagla(telefon, aday.telefon, aramaBasladi) }]
      : []),
    ...(aday.unvan ? [{ etiket: t('saha:kart.unvan'), deger: aday.unvan }] : []),
    ...(aday.etiket ? [{ etiket: t('crm:alan.kaynakEtiketi'), deger: aday.etiket }] : []),
    ...(aday.eposta ? [{ etiket: t('crm:alan.eposta'), deger: bagla(eposta, aday.eposta) }] : []),
    ...(aday.sehir ? [{ etiket: t('saha:kart.sehir'), deger: aday.sehir }] : []),
    ...(aday.ilce ? [{ etiket: t('crm:alan.ilce'), deger: aday.ilce }] : []),
    ...(aday.is_merkezi ? [{ etiket: t('crm:alan.isMerkezi'), deger: aday.is_merkezi }] : []),
    ...(temsilciGoster ? [{ etiket: t('crm:alan.sorumlu'), deger: aday.sahip_adi }] : []),
    { etiket: t('crm:aday.bilgi.kaynak'), deger: kaynakAdi(t, aday.kaynak) },
    { etiket: t('crm:alan.kayit'), deger: <TarihMetni deger={aday.kayit_tarihi} /> },
    {
      etiket: t('crm:alan.sonTemas'),
      deger: aday.son_temas_tarihi ? (
        <TarihMetni deger={aday.son_temas_tarihi} />
      ) : (
        t('crm:alan.sonTemasYok')
      ),
    },
    // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
    ...aday.ozel_alanlar.map((alan) => ({
      kimlik: `ozel-${alan.anahtar}`,
      etiket: alan.etiket,
      deger: alan.deger,
    })),
  ];
  const eksikler = [
    ...(aday.kurum_adi ? [] : [t('crm:aday.bilgi.eksik.kurum')]),
    ...(aday.ihtiyac ? [] : [t('crm:aday.bilgi.eksik.ihtiyac')]),
  ];
  return (
    <Bolum baslik={t('crm:aday.bilgilerBasligi')}>
      <div className={stiller.kutu}>
        <dl className={stiller.satirlar}>
          {satirlar.map((satir) => (
            <div key={satir.kimlik ?? satir.etiket} className={stiller.satir}>
              <dt>{satir.etiket}</dt>
              <dd>{satir.deger}</dd>
            </div>
          ))}
        </dl>
        {/* Telefon ya da e-posta yeterlidir. Biri varsa öteki eksik sayılmaz. */}
        {aday.telefon || aday.eposta ? null : (
          <p className={ortak.ikincilCumle}>{t('crm:aday.bilgi.iletisimEksik')}</p>
        )}
        {eksikler.length > 0 ? (
          <p className={ortak.ikincilCumle}>
            {t('crm:aday.bilgi.eksikler', {
              liste: new Intl.ListFormat('tr', { type: 'conjunction' }).format(eksikler),
            })}
          </p>
        ) : null}
      </div>
    </Bolum>
  );
}
