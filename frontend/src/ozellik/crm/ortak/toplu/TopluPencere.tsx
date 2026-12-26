import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { sayi } from '@/uygulama/bicim';
import { Sorular } from '../../adaylar/DurumSecici';
import { yolGrubuMu } from '../../adaylar/useDurumSecici';
import {
  useDurumKatalogu,
  useSorumlularSorgusu,
  type AsamaKodu,
  type DurumCevaplari,
  type KayipNedeni,
} from '../../sorgular';
import { GunSecimi } from '../../ayarlar/GunSecimi';
import listeStilleri from '../liste/liste.module.css';
import { ListePenceresi } from '../liste/ListePenceresi';
import type { ListeDenetimi } from '../liste/useListeDenetimi';
import { hataMesaji } from '../model';
import {
  devirNotu,
  onayCumlesi,
  pencereBasligi,
  uygulaMetni,
  type TopluIslemAdi,
} from './islemler';
import { useTopluBaslat, type TopluIstek } from './sorgular';
import stiller from './toplu.module.css';
import { SECIM_SINIRI, type TopluSecim } from './useTopluSecim';

interface Deger {
  sahip?: string;
  grup?: string;
  durum?: string;
  cevaplar: DurumCevaplari;
  asama?: string;
  neden?: string;
  gun?: string | null;
}
const BOS: Deger = { cevaplar: {} };
/** Randevunun günü ve saati her müşteride ayrıdır. Bu durum topluca seçilmez. */
const RANDEVU = 'planlandi';

/**
 * Toplu işlemin penceresi. Kullanıcı yeni temsilciyi, sorumluyu, durumu, aşamayı ya da günü seçer.
 * Pencere kaç kaydın değişeceğini ve işlemin geri alınmadığını onaydan önce yazar.
 */
export default function TopluPencere({
  islem,
  kapat,
  secim,
  denetim,
  talepSorumlulari,
}: {
  islem: TopluIslemAdi | null;
  kapat: () => void;
  secim: TopluSecim;
  denetim: ListeDenetimi;
  /** Talebin atanabildiği kişiler. Tekil atamadaki listedir. */
  talepSorumlulari: readonly { kod: string; ad: string }[];
}) {
  const { t } = useTranslation();
  const [sonIslem, setSonIslem] = useState(islem);
  const [deger, setDeger] = useState<Deger>(BOS);
  const baslat = useTopluBaslat();
  const talep = secim.tur === 'talep';
  const sorumlular = useSorumlularSorgusu(islem === 'devret' && !talep);
  const katalog = useDurumKatalogu(islem === 'durum');
  if (islem !== null && islem !== sonIslem) {
    setSonIslem(islem);
    setDeger(BOS);
  }
  // Pencere kapanırken içeriği yerinde kalır.
  const gosterilen = islem ?? sonIslem;

  const gruplar = (katalog.data?.gruplar ?? []).filter((g) => yolGrubuMu(g.kod));
  const grup = gruplar.find((g) => g.kod === deger.grup);
  const durum = grup?.durumlar.find((d) => d.kod === deger.durum);
  const secilen = durum && {
    ...durum,
    // Telefon numarası her müşteride ayrıdır. Toplu işlemde sorulmaz.
    sorular: durum.sorular.filter((s) => s.alan !== 'telefon'),
  };
  const alan = (ad: string) => denetim.alanlar.find((a) => a.alan === ad)?.secenekler ?? [];
  const secenek = (liste: readonly { kod: string; ad: string }[]) =>
    liste.map((s) => ({ value: s.kod, label: s.ad }));

  function istekDegerleri(): TopluIstek['degerler'] | null {
    if (gosterilen === 'devret') return deger.sahip ? { sahip_kodu: deger.sahip } : null;
    if (gosterilen === 'durum') {
      return grup && secilen
        ? { grup: grup.kod, durum: secilen.kod, cevaplar: deger.cevaplar }
        : null;
    }
    if (gosterilen === 'tamamla') return {};
    if (gosterilen === 'gun') return deger.gun ? { bitis_tarihi: deger.gun } : null;
    const { asama, neden } = deger;
    if (!asama || (asama === 'kaybedildi' && !neden)) return null;
    return {
      asama: asama as AsamaKodu,
      ...(asama === 'kaybedildi' ? { kayip_nedeni: neden as KayipNedeni } : {}),
    };
  }
  const degerler = istekDegerleri();
  const adet = sayi(secim.sayi);
  const not = gosterilen === 'devret' ? devirNotu(t, secim.tur) : null;

  function uygula() {
    if (!degerler || !gosterilen || baslat.isPending) return;
    baslat.mutate(
      { kayit_turu: secim.tur, islem: gosterilen, degerler, ...secim.istek() },
      {
        onSuccess: () => {
          setDeger(BOS);
          secim.birak();
          kapat();
        },
      },
    );
  }
  function kapatVeSil() {
    baslat.reset();
    kapat();
  }

  return (
    <ListePenceresi
      acik={islem !== null}
      kapat={kapatVeSil}
      baslik={gosterilen ? pencereBasligi(t, secim.tur, gosterilen) : ''}
      genislik="30rem"
      alt={
        <div className={stiller.pencereAlti}>
          <IkincilDugme onClick={kapatVeSil}>{t('crm:topluIslem.vazgec')}</IkincilDugme>
          <AnaDugme disabled={!degerler} loading={baslat.isPending} onClick={uygula}>
            {gosterilen ? uygulaMetni(t, secim.tur, gosterilen, adet) : ''}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.form}>
        {gosterilen === 'devret' ? (
          <MarkaliSecim
            etiket={talep ? t('crm:topluIslem.yeniSorumlu') : t('crm:topluIslem.temsilci')}
            showSearch
            optionFilterProp="label"
            value={deger.sahip}
            options={secenek(talep ? talepSorumlulari : (sorumlular.data ?? []))}
            onChange={(sahip) => setDeger({ ...deger, sahip })}
          />
        ) : null}
        {gosterilen === 'durum' ? (
          <>
            <MarkaliSecim
              etiket={t('crm:topluIslem.grup')}
              value={deger.grup}
              options={secenek(gruplar)}
              onChange={(yeni) => setDeger({ grup: yeni, cevaplar: {} })}
            />
            {grup ? (
              <MarkaliSecim
                etiket={t('crm:topluIslem.yeniDurum')}
                value={deger.durum}
                options={secenek(grup.durumlar.filter((d) => d.kod !== RANDEVU))}
                onChange={(yeni) => setDeger({ grup: deger.grup, durum: yeni, cevaplar: {} })}
              />
            ) : null}
            {grup?.durumlar.some((d) => d.kod === RANDEVU) ? (
              <p className={listeStilleri.not}>{t('crm:topluIslem.randevu')}</p>
            ) : null}
            {secilen ? (
              <>
                <p className={listeStilleri.not} role="status">
                  {secilen.aciklama}
                </p>
                <Sorular
                  model={{
                    secilen,
                    cevaplar: deger.cevaplar,
                    cevapla: (yeni) =>
                      setDeger({ ...deger, cevaplar: { ...deger.cevaplar, ...yeni } }),
                    konular: katalog.data?.konular ?? [],
                    nedenler: katalog.data?.nedenler ?? [],
                  }}
                />
              </>
            ) : null}
          </>
        ) : null}
        {gosterilen === 'asama' ? (
          <>
            <MarkaliSecim
              etiket={t('crm:topluIslem.yeniAsama')}
              value={deger.asama}
              options={secenek(alan('asama'))}
              onChange={(asama) => setDeger({ ...deger, asama })}
            />
            {deger.asama === 'kaybedildi' ? (
              <MarkaliSecim
                etiket={t('crm:topluIslem.kayipNedeni')}
                value={deger.neden}
                options={secenek(alan('kayip_nedeni'))}
                onChange={(neden) => setDeger({ ...deger, neden })}
              />
            ) : null}
          </>
        ) : null}
        {gosterilen === 'gun' ? (
          <GunSecimi
            etiket={t('crm:topluIslem.yeniGun')}
            gun={deger.gun ?? null}
            bugundenSonra
            onSec={(gun) => setDeger({ ...deger, gun })}
          />
        ) : null}
        {not ? <p className={listeStilleri.not}>{not}</p> : null}
        <p className={stiller.onay}>{onayCumlesi(t, secim.tur, adet)}</p>
        {secim.sayi > SECIM_SINIRI ? (
          <p className={listeStilleri.not}>{t('crm:topluIslem.arkaPlan')}</p>
        ) : null}
        {baslat.error ? (
          <p className={listeStilleri.hata} role="alert">
            {hataMesaji(baslat.error) ?? t('crm:durum.islemHatasi')}
          </p>
        ) : null}
      </div>
    </ListePenceresi>
  );
}
