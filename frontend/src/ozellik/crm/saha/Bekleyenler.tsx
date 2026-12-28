import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  gitmeyenler,
  isDegistir,
  isSil,
  musteriSil,
  useSaha,
  yenidenGonder,
  type MusteriKaydi,
  type SahaIsi,
} from '@/baglanti/saha';
import type { Sema } from '@/baglanti/api';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ArrowLeftIcon, ArrowsClockwiseIcon, CheckIcon, TrashIcon } from '@/tasarim/simge';
import { KartAcDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { YazilmayanBilgiCumlesi } from '../ortak/kisiler/YazilmayanBilgi';
import { randevuCumlesi } from './gunler';
import stiller from './saha.module.css';

/** Gitmeyen fotoğraf da tek dokunuşla açılır. Kişi neyi sildiğini görür. */
function BekleyenKart({ is, ad }: { is: SahaIsi; ad: string }) {
  if (is.govde.tur !== 'foto') return null;
  const { kart, foto } = is.govde;
  const yuzler = [{ yuz: kart?.yuz ?? 'on', kod: foto, yerel: true }];
  return (
    <KartAcDugmesi
      yer={`bekleyen-${is.kimlik}`}
      ad={ad}
      kartlar={[{ kimlik: is.kimlik, ad: '', yuzler }]}
    />
  );
}

/** Silinecek kayıtların sayısı. Müşteri en üsttedir, sonra ona bağlı kayıtlar gelir. */
function useSayimlar(isler: readonly SahaIsi[]): { tur: string; cumle: string }[] {
  const { t } = useTranslation();
  const say = (tur: SahaIsi['govde']['tur']) => isler.filter((i) => i.govde.tur === tur).length;
  const sayimlar = [
    { tur: 'aday', sayi: say('aday'), cumle: t('saha:bekleyen.sayi.aday', { sayi: say('aday') }) },
    {
      tur: 'duzelt',
      sayi: say('aday-duzelt'),
      cumle: t('saha:bekleyen.sayi.duzeltme', { sayi: say('aday-duzelt') }),
    },
    { tur: 'kisi', sayi: say('kisi'), cumle: t('saha:bekleyen.sayi.kisi', { sayi: say('kisi') }) },
    {
      tur: 'kisi-duzelt',
      sayi: say('kisi-duzelt'),
      cumle: t('saha:bekleyen.sayi.kisiDuzeltme', { sayi: say('kisi-duzelt') }),
    },
    {
      tur: 'ana',
      sayi: say('ana-kisi'),
      cumle: t('saha:bekleyen.sayi.anaKisi', { sayi: say('ana-kisi') }),
    },
    { tur: 'not', sayi: say('not'), cumle: t('saha:bekleyen.sayi.not', { sayi: say('not') }) },
    {
      tur: 'randevu',
      sayi: say('randevu'),
      cumle: t('saha:bekleyen.sayi.randevu', { sayi: say('randevu') }),
    },
    { tur: 'foto', sayi: say('foto'), cumle: t('saha:bekleyen.sayi.foto', { sayi: say('foto') }) },
  ];
  return sayimlar.filter(({ sayi }) => sayi > 0);
}

/**
 * Silmeden önceki soru. Müşteri kaydedilmediyse ona bağlı kayıtlar da gidemez.
 * Hepsi birlikte silinir. Bu yüzden neyin silineceği tek tek sayılır.
 */
function SilmeSorusu({ is, ad, vazgec }: { is: SahaIsi; ad: string; vazgec: () => void }) {
  const { t } = useTranslation();
  const kalan = gitmeyenler(useSaha());
  const musteriyle = is.govde.tur === 'aday';
  const silinecek = musteriyle ? kalan.filter((i) => i.musteri === is.musteri) : [is];
  const sayimlar = useSayimlar(silinecek);
  const soru = musteriyle
    ? t('saha:bekleyen.musteriSilSorusu', { ad })
    : t('saha:bekleyen.silSorusu');
  return (
    <div role="group" aria-label={soru} className={stiller.dikey}>
      <p>
        <strong>{soru}</strong> {t('saha:bekleyen.silinecek')}
      </p>
      <ul className={stiller.silinecekler}>
        {sayimlar.map(({ tur, cumle }) => (
          <li key={tur}>{cumle}</li>
        ))}
      </ul>
      <EylemSatiri>
        <IkincilDugme autoFocus icon={<ArrowLeftIcon aria-hidden size={20} />} onClick={vazgec}>
          {t('saha:bekleyen.silmeyin')}
        </IkincilDugme>
        <IkincilDugme
          data-ton="tehlike"
          icon={<TrashIcon aria-hidden size={20} />}
          onClick={() => (musteriyle ? musteriSil(is.musteri) : isSil(is.kimlik))}
        >
          {t(silinecek.length > 1 ? 'saha:bekleyen.hepsiniSil' : 'saha:bekleyen.silOnay')}
        </IkincilDugme>
      </EylemSatiri>
    </div>
  );
}

/** Gitmeyen kaydın düğmeleri: aç, yeniden gönder, sil. "Silin" önce sorar. */
function KayitDugmeleri({ is, ad }: { is: SahaIsi; ad: string }) {
  const { t } = useTranslation();
  const [soruyor, setSoruyor] = useState(false);
  const vazgecti = useRef(false);
  const sil = useRef<HTMLButtonElement>(null);
  // Kişi vazgeçince klavye odağı bastığı düğmeye döner.
  useEffect(() => {
    if (!soruyor && vazgecti.current) sil.current?.focus();
    vazgecti.current = soruyor;
  }, [soruyor]);

  if (soruyor) return <SilmeSorusu is={is} ad={ad} vazgec={() => setSoruyor(false)} />;
  return (
    <EylemSatiri>
      {is.govde.tur === 'foto' ? <BekleyenKart is={is} ad={ad} /> : null}
      <IkincilDugme
        icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
        onClick={() => yenidenGonder(is.kimlik)}
      >
        {t('saha:bekleyen.yenidenGonder')}
      </IkincilDugme>
      <IkincilDugme
        ref={sil}
        icon={<TrashIcon aria-hidden size={20} />}
        onClick={() => setSoruyor(true)}
      >
        {t('saha:bekleyen.sil')}
      </IkincilDugme>
    </EylemSatiri>
  );
}

/** Zaten kayıtlı olan ve yazılan bilgisi değişmeyen kişiler. Kullanıcı kapatana kadar durur. */
export function YazilmayanKisiler({ isler }: { isler: readonly SahaIsi[] }) {
  const { t } = useTranslation();
  if (isler.length === 0) return null;
  return (
    <ul className={stiller.bekleyenler} data-parca="yazilmayan-bilgi">
      {isler.map(({ kimlik, govde, yazilmayan }) =>
        yazilmayan && govde.tur === 'kisi' ? (
          <li key={kimlik} className={stiller.dikey} role="status">
            <p>{t('kayitkisileri:kayitliydi', { ad: govde.alanlar.ad })}</p>
            <YazilmayanBilgiCumlesi {...yazilmayan} />
            <IkincilDugme
              icon={<CheckIcon aria-hidden size={20} />}
              onClick={() => isDegistir(kimlik, { yazilmayan: undefined })}
            >
              {t('kayitkisileri:yazilmayan.kapat')}
            </IkincilDugme>
          </li>
        ) : null,
      )}
    </ul>
  );
}

/** Sunucuya gitmeyen işler: hangisi, neden ve ne yapılacağı. */
export function Bekleyenler({
  isler,
  musteriler,
  turler,
}: {
  isler: readonly SahaIsi[];
  musteriler: Record<string, MusteriKaydi>;
  turler: readonly Sema<'CrmRandevuTuru'>[];
}) {
  const { t } = useTranslation();
  if (isler.length === 0) return null;
  const hatalar = isler.filter((i) => i.durum === 'hata');
  const bekleyen = new Map<string, number>();
  for (const i of isler)
    if (i.durum === 'bekliyor') bekleyen.set(i.musteri, (bekleyen.get(i.musteri) ?? 0) + 1);
  const adi = (musteri: string) => musteriler[musteri]?.ad || t('saha:bekleyen.adsiz');

  function cumle({ govde }: SahaIsi): string {
    switch (govde.tur) {
      case 'aday':
        return t('saha:bekleyen.is.aday');
      case 'aday-duzelt':
        return t('saha:bekleyen.is.adayDuzelt');
      case 'not':
        return t('saha:bekleyen.is.not', { metin: govde.metin });
      case 'foto':
        return t('saha:bekleyen.is.foto');
      case 'kisi':
        return t('saha:bekleyen.is.kisi', { ad: govde.alanlar.ad });
      case 'kisi-duzelt':
        return t('saha:bekleyen.is.kisiDuzelt', { ad: govde.alanlar.ad });
      case 'ana-kisi':
        return t('saha:bekleyen.is.anaKisi');
      case 'randevu': {
        const { tur, tarih, saat } = govde.randevu;
        const is = turler.find((x) => x.kod === tur)?.is ?? '';
        return t('saha:bekleyen.is.randevu', { cumle: randevuCumlesi(tarih, saat, is) });
      }
    }
  }

  return (
    <section className={stiller.bekleyenler} data-parca="bekleyen-kayitlar">
      <h3 className={stiller.etiket}>{t('saha:bekleyen.baslik')}</h3>
      <ul className={stiller.dikey}>
        {[...bekleyen].map(([musteri, sayi]) => (
          <li key={musteri} className={stiller.yardim}>
            {t('saha:bekleyen.bekliyor', { ad: adi(musteri), sayi })}
          </li>
        ))}
        {hatalar.map((i) => (
          <li key={i.kimlik} className={stiller.dikey}>
            <p className={stiller.vurgu}>{adi(i.musteri)}</p>
            <p className={stiller.hata}>
              {cumle(i)} {i.hata?.mesaj}
            </p>
            <KayitDugmeleri is={i} ad={adi(i.musteri)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
