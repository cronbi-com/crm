import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import {
  kimlikUret,
  kisiTaslagiDolu,
  sahaDurumu,
  useSaha,
  type KisiSonucu,
  type KisiTaslagi,
  type YazilmayanBilgi,
} from '@/baglanti/saha';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SecimDugmesi } from '@/katalog/SecimDugmesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { PencilSimpleIcon, PhoneIcon, UserPlusIcon } from '@/tasarim/simge';
import type { KayitKisisi } from '../../sorgular';
import crm from '../crm.module.css';
import { KayitKartDugmesi } from '../kartvizit/KartDugmesi';
import { telefonBaglantisi } from '../model';
import { Bolum } from '../parcalar';
import { useIzinler } from '../useIzinler';
import { AnaKisiPenceresi } from './AnaKisiPenceresi';
import { kartlariDagit } from './kisiKartlari';
import { KisiPenceresi } from './KisiPenceresi';
import stiller from './kisiler.module.css';
import { kisiAnahtari } from './useKisiYazma';
import { YazilmayanBilgiCumlesi } from './YazilmayanBilgi';

type Tur = Sema<'CrmYeniKayitKisisi'>['kayit_turu'];
/** `ek` kişinin altında yazan bilgidir. Örneğin fırsat sayısı. */
type Kisi = KayitKisisi & { ek?: ReactNode };

/** Başka bir düğmeden istenen ekleme formu. `istendi` doğru olunca form açılır, sonra `karsilandi` çağrılır. */
export interface KisiEklemeIstegi {
  istendi: boolean;
  karsilandi: () => void;
}

interface Ozellikler {
  tur: Tur;
  kod: string;
  /** Kaydın adı. Kartta kişi yazmıyorsa pencerede bu ad görünür. */
  ad: string;
  kisiler: readonly Kisi[];
  kartlar: readonly Sema<'CrmKartvizit'>[] | undefined;
  /** Kayıt kapandıysa kişi eklenmez ve değişmez. */
  kapali?: boolean;
  ekleme?: KisiEklemeIstegi | undefined;
}

function KisiSatiri({
  kisi,
  kartlar,
  tur,
  kod,
  kisiVar,
}: Pick<Ozellikler, 'tur' | 'kod'> & {
  kisi: Kisi;
  kartlar: readonly Sema<'CrmKartvizit'>[];
  /** Kayıtta bu kişiden başka kişi de var. */
  kisiVar: boolean;
}) {
  const { t } = useTranslation();
  const numara = telefonBaglantisi(kisi.arama_telefonu);
  // Adayın ana kişisini sayfanın büyük arama düğmesi arar.
  const aranir = numara !== null && !(tur === 'aday' && kisi.ana);
  return (
    <li className={stiller.kisi}>
      <span className={stiller.yazi}>
        {kisi.kod ? (
          <Link to={`/crm/kisiler/${kisi.kod}`} className={crm.kayitBaglantisi}>
            {kisi.ad}
          </Link>
        ) : (
          <span className={stiller.ad}>{kisi.ad}</span>
        )}
        {kisi.unvan ? <span>{kisi.unvan}</span> : null}
        {kisi.telefon ? null : <span>{t('saha:kontrol.telefonYok')}</span>}
        {kisi.ana && kisiVar && tur === 'aday' ? (
          <span className={stiller.yardim}>{t('kayitkisileri:ana')}</span>
        ) : null}
        {kisi.ek}
      </span>
      <div className={stiller.eylemler}>
        <EylemSatiri>
          {aranir ? (
            <IkincilDugme
              href={numara}
              icon={<PhoneIcon aria-hidden size={20} />}
              aria-label={t('crm:kart.eylemAdi', { eylem: t('crm:kart.arayin'), ad: kisi.ad })}
            >
              {t('crm:kart.arayin')}
            </IkincilDugme>
          ) : null}
          <KayitKartDugmesi
            kayit={{ tur, kod }}
            ad={kisi.ad}
            kartlar={kartlar}
            kisi={kisi.kod ?? (kisi.ana ? 'ana' : null)}
          />
        </EylemSatiri>
      </div>
    </li>
  );
}

const SONUC_CUMLESI = {
  eklendi: 'kayitkisileri:eklendi',
  kayitliydi: 'kayitkisileri:kayitliydi',
  kaydedildi: 'kayitkisileri:kaydedildi',
  duzeltilmedi: 'kayitkisileri:duzeltilmedi',
} as const satisfies Record<KisiSonucu, string>;

/** Yarım kalan kişinin durumu. Kişi kaydedildiyse yalnız kalan iş söylenir. */
function yarimCumlesi(t: TFunction, { kayitli, duzeltilecek, istek }: KisiTaslagi): string {
  if (kayitli && duzeltilecek) return t('kayitkisileri:yarimDuzeltme', { ad: kayitli.ad });
  if (kayitli) return t('kayitkisileri:yarimFotograf', { ad: kayitli.ad });
  return istek.giden ? t('kayitkisileri:yarimBelirsiz') : t('kayitkisileri:yarimVar');
}

/**
 * Kaydın "Kişiler" bölümü: ad, görev, arama ve kart. Aday, fırsat ve kurum sayfası bunu kullanır.
 * Kart fotoğrafı duran ama kişisi yazılmamış kart en üstte söylenir.
 */
export function KayitKisileri({
  tur,
  kod,
  ad,
  kisiler,
  kartlar = [],
  kapali = false,
  ekleme,
}: Ozellikler) {
  const { t } = useTranslation();
  const izin = useIzinler();
  // Müşteri desteği fırsatı yalnız okur, öteki kayıtlara kişi ekler.
  const yazabilir = tur === 'firsat' ? izin.firsatYazabilir : izin.yazabilir;
  const [acik, setAcik] = useState<'kisi' | 'ana' | null>(null);
  // Pencere, sayfa ya da oturum kapanınca yazılanlar durur. Sayfa yarım kalan kişiyi söyler.
  const yarim =
    useSaha().kisiTaslaklari?.[kisiAnahtari({ kayit_turu: tur, kayit_kodu: kod }, null)];
  // Kişi kaydedilince ya da kart değişince form yenilenir.
  const [form, setForm] = useState<{ anahtar: string; kart: Sema<'CrmKartvizit'> | null }>();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [yazilmayan, setYazilmayan] = useState<YazilmayanBilgi>();
  const cumle = useRef<HTMLParagraphElement>(null);
  const { kisilerin, kisisiz, oteki } = kartlariDagit(kisiler, kartlar);
  const [ilkKisisiz] = kisisiz;
  const yazar = yazabilir && !kapali;
  const degisir = tur === 'aday' && kisiler.some((k) => k.kod && !k.ana);

  function sonucuSil() {
    setSonuc(null);
    setYazilmayan(undefined);
  }
  function kisiAc(kart: Sema<'CrmKartvizit'> | null) {
    sonucuSil();
    // Kayıtlı kartın taslağı boşsa pencere kapanınca silinir. Form yenilenir ve kart yeniden okunur.
    const kartSilindi =
      kart !== null &&
      !sahaDurumu().kisiTaslaklari?.[kisiAnahtari({ kayit_turu: tur, kayit_kodu: kod }, kart)];
    if (!form || form.kart?.kimlik !== kart?.kimlik || kartSilindi)
      setForm({ anahtar: kimlikUret(), kart });
    setAcik('kisi');
  }
  function bitti(metin: string) {
    setSonuc(metin);
    setAcik(null);
    setForm(undefined);
  }

  // İstek bir kez karşılanır. Bölüm yeniden açılınca form kendiliğinden gelmez.
  const eklemeIstendi = ekleme?.istendi ?? false;
  const [eklemeAcildi, setEklemeAcildi] = useState(false);
  if (eklemeIstendi !== eklemeAcildi) {
    setEklemeAcildi(eklemeIstendi);
    if (eklemeIstendi && yazar) kisiAc(null);
  }
  const karsilandi = useEffectEvent(() => ekleme?.karsilandi());
  useEffect(() => {
    if (eklemeIstendi) karsilandi();
  }, [eklemeIstendi]);

  // Açan düğme listeden çıkmış olabilir. Odak sonuç cümlesine geçer.
  useEffect(() => {
    if (sonuc) cumle.current?.focus();
  }, [sonuc]);

  return (
    <Bolum baslik={t('kayitkisileri:baslik')}>
      {ilkKisisiz ? (
        <UyariKutusu
          baslik={t('kayitkisileri:kontrolEdin', { sayi: kisisiz.length })}
          aiDugmesi={false}
          eylem={
            <EylemSatiri>
              {yazar ? (
                <IkincilDugme
                  icon={<PencilSimpleIcon aria-hidden size={20} />}
                  onClick={() => kisiAc(ilkKisisiz)}
                >
                  {t('saha:kontrol.kisiyiYazin')}
                </IkincilDugme>
              ) : null}
              <KayitKartDugmesi kayit={{ tur, kod }} ad={ad} kartlar={kisisiz} kisi={null} />
            </EylemSatiri>
          }
        >
          {t('kayitkisileri:kontrolAciklama')}
        </UyariKutusu>
      ) : null}
      {kisiler.length > 0 ? (
        <ul className={stiller.liste} aria-label={t('kayitkisileri:baslik')}>
          {kisiler.map((kisi, sira) => (
            <KisiSatiri
              key={kisi.kod ?? `${kisi.ad}-${sira}`}
              tur={tur}
              kod={kod}
              kisi={kisi}
              kartlar={kisilerin[sira] ?? []}
              kisiVar={kisiler.length > 1}
            />
          ))}
        </ul>
      ) : (
        <p className={stiller.yardim}>{t('kayitkisileri:bos')}</p>
      )}
      {oteki.length > 0 ? (
        <KayitKartDugmesi kayit={{ tur, kod }} ad={ad} kartlar={oteki} kisi={null} />
      ) : null}
      {yazar && kisilerin.some((k) => k.length === 0) ? (
        <p className={stiller.yardim}>{t('kartvizit:saklama')}</p>
      ) : null}
      <p role="status" ref={cumle} tabIndex={-1} className={stiller.sonuc}>
        {sonuc}
      </p>
      {yazilmayan ? <YazilmayanBilgiCumlesi {...yazilmayan} /> : null}
      {yazar && yarim && acik !== 'kisi' && kisiTaslagiDolu(yarim) ? (
        <p className={stiller.yardim}>{yarimCumlesi(t, yarim)}</p>
      ) : null}
      {yazar ? (
        <EylemSatiri>
          <IkincilDugme
            icon={<UserPlusIcon aria-hidden size={20} />}
            aria-haspopup="dialog"
            onClick={() => kisiAc(null)}
          >
            {t('kayitkisileri:ekle')}
          </IkincilDugme>
          {degisir ? (
            <SecimDugmesi
              onClick={() => {
                sonucuSil();
                setAcik('ana');
              }}
            >
              {t('saha:kontrol.kisiyiDegistirin')}
            </SecimDugmesi>
          ) : null}
        </EylemSatiri>
      ) : null}
      {form ? (
        <KisiPenceresi
          key={form.anahtar}
          kayit={{ kayit_turu: tur, kayit_kodu: kod }}
          kart={form.kart}
          acik={acik === 'kisi'}
          kapat={() => setAcik(null)}
          silindi={(silinen) =>
            bitti(t(silinen === 'yazi' ? 'kayitkisileri:silindi' : 'kayitkisileri:kartSilindi'))
          }
          otekindeBitti={() => {
            if (acik === 'kisi') bitti(t('kayitkisileri:otekindeBitti'));
          }}
          bitti={({ ad: yeniAd, kod: kisiKodu, sonuc: nasil, yazilmayan: alanlar }) => {
            bitti(t(SONUC_CUMLESI[nasil], { ad: yeniAd }));
            if (alanlar)
              setYazilmayan({ kayit: kisiKodu ? { tur: 'kisi', kod: kisiKodu } : null, alanlar });
          }}
        />
      ) : null}
      {degisir && yazar ? (
        <AnaKisiPenceresi
          aday={kod}
          kisiler={kisiler}
          acik={acik === 'ana'}
          kapat={() => setAcik(null)}
          bitti={(yeniAd) => bitti(t('kayitkisileri:degisti', { ad: yeniAd }))}
        />
      ) : null}
    </Bolum>
  );
}
