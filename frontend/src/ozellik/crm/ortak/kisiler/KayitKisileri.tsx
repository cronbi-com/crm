import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { kimlikUret } from '@/baglanti/saha';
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

type Tur = Sema<'CrmYeniKayitKisisi'>['kayit_turu'];
/** `ek` kişinin altında yazan bilgidir. Örneğin fırsat sayısı. */
type Kisi = KayitKisisi & { ek?: ReactNode };

interface Ozellikler {
  tur: Tur;
  kod: string;
  /** Kaydın adı. Kartta kişi yazmıyorsa pencerede bu ad görünür. */
  ad: string;
  kisiler: readonly Kisi[];
  kartlar: readonly Sema<'CrmKartvizit'>[] | undefined;
  /** Kayıt kapandıysa kişi eklenmez ve değişmez. */
  kapali?: boolean;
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

/**
 * Kaydın "Kişiler" bölümü: ad, görev, arama ve kart. Aday, fırsat ve kurum sayfası bunu kullanır.
 * Kart fotoğrafı duran ama kişisi yazılmamış kart en üstte söylenir.
 */
export function KayitKisileri({ tur, kod, ad, kisiler, kartlar = [], kapali = false }: Ozellikler) {
  const { t } = useTranslation();
  const izin = useIzinler();
  // Müşteri desteği fırsatı yalnız okur, öteki kayıtlara kişi ekler.
  const yazabilir = tur === 'firsat' ? izin.firsatYazabilir : izin.yazabilir;
  const [acik, setAcik] = useState<'kisi' | 'ana' | null>(null);
  // Pencere kapanınca yazılanlar durur. Kişi kaydedilince ya da kart değişince form yenilenir.
  const [form, setForm] = useState<{ anahtar: string; kart: Sema<'CrmKartvizit'> | null }>();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const cumle = useRef<HTMLParagraphElement>(null);
  const { kisilerin, kisisiz, oteki } = kartlariDagit(kisiler, kartlar);
  const [ilkKisisiz] = kisisiz;
  const yazar = yazabilir && !kapali;
  const degisir = tur === 'aday' && kisiler.some((k) => k.kod && !k.ana);

  function kisiAc(kart: Sema<'CrmKartvizit'> | null) {
    setSonuc(null);
    if (!form || form.kart?.kimlik !== kart?.kimlik) setForm({ anahtar: kimlikUret(), kart });
    setAcik('kisi');
  }
  function bitti(metin: string) {
    setSonuc(metin);
    setAcik(null);
    setForm(undefined);
  }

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
                setSonuc(null);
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
          bitti={({ ad: yeniAd, yeni }) =>
            bitti(t(yeni ? 'kayitkisileri:eklendi' : 'kayitkisileri:kayitliydi', { ad: yeniAd }))
          }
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
