import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IzAdimlari } from '@/katalog/IzAdimlari';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { hakedisSatiriAi } from '../parcalar/ai';
import { useSatir, type SatirBaglantisi, type SatirIcerigi } from './useSatir';
import stiller from './SatirSayfasi.module.css';

function metinMi(deger: unknown): deger is string {
  return typeof deger === 'string' && deger.length > 0;
}

/** Görünüm modelinin bağlantısını çizer. Dokunma alanı en az 44 pikseldir. */
function SatirLinki({ baglanti }: { baglanti: SatirBaglantisi }) {
  return (
    <Link to={baglanti.yol} search={baglanti.arama ?? {}} className={stiller.baglanti}>
      {baglanti.metin}
    </Link>
  );
}

/** "Bu tutar neden bu kadar?" ekranı. Yalnız çizer. Veri ve cümleler görünüm modelinden gelir. */
export function SatirSayfasi() {
  const { t } = useTranslation();
  const parametreler: Record<string, unknown> = useParams({ strict: false });
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const model = useSatir({
    ay: metinMi(parametreler.ay) ? parametreler.ay : undefined,
    no: metinMi(parametreler.no) ? parametreler.no : undefined,
    ortak: metinMi(arama.ortak) ? arama.ortak : undefined,
  });
  const bulunamadi = model.durum === 'bulunamadi';

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t('hakedis:rotalar.hakedis-satir.baslik')}
        aciklama={t('hakedis:rotalar.hakedis-satir.soru')}
        ust={bulunamadi ? undefined : <SatirLinki baglanti={model.geri} />}
      />
      {model.durum === 'yukleniyor' ? (
        <YukleniyorDurumu metin={t('hakedis:satir.yukleniyor')} />
      ) : null}
      {model.durum === 'hata' ? (
        <HataDurumu
          baslik={t('hakedis:satir.hataBaslik')}
          aciklama={t('hakedis:ortak.hataAciklama')}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      {bulunamadi ? (
        <BosDurum
          baslik={t('hakedis:satir.bulunamadiBaslik')}
          aciklama={t('hakedis:satir.bulunamadiAciklama')}
          eylem={<SatirLinki baglanti={model.geri} />}
        />
      ) : null}
      {model.durum === 'ortakSecin' ? <OrtakSecimi secenekler={model.ortakSecenekleri} /> : null}
      {model.durum === 'hazir' && model.icerik ? (
        <SatirIcerigiBolumu icerik={model.icerik} />
      ) : null}
    </div>
  );
}

/** Yönetim ekibi için: aynı numaralı satırların ortakları. Her ortak ayrı bağlantıdır. */
function OrtakSecimi({ secenekler }: { secenekler: SatirBaglantisi[] }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="satir-ortak-secin-basligi">
      <h2 id="satir-ortak-secin-basligi" className={stiller.altBaslik}>
        {t('hakedis:satir.ortakSecin.baslik')}
      </h2>
      <p className={stiller.cumle}>{t('hakedis:satir.ortakSecin.aciklama')}</p>
      <ul className={stiller.secimListesi} aria-label={t('hakedis:satir.ortakSecin.listeBasligi')}>
        {secenekler.map((secenek) => (
          <li key={secenek.arama?.ortak ?? secenek.metin}>
            <SatirLinki baglanti={secenek} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Bu ekran zaten sunucunun hesap izini gösterir. Bu yüzden satırın AI düğmeleri
 * "Açıklayın" eylemini sunmaz. Soru ve rapor eylemleri vardır.
 * Asistana satırın kimliği gider, tutar gitmez.
 */
function SatirIcerigiBolumu({ icerik }: { icerik: SatirIcerigi }) {
  const { t } = useTranslation();
  const satirAi = (eylemler: Parameters<typeof hakedisSatiriAi>[4]) =>
    hakedisSatiriAi(t, icerik.kimlik, icerik.no, icerik.ortakAdi, eylemler);
  const alanAi = satirAi(['sor', 'rapor']);
  return (
    <>
      <CevapBolumu baslik={t('hakedis:satir.cevapBasligi')} ai={alanAi}>
        <p>
          <TutarCumlesi deger={icerik.tutar} kalip={icerik.tutarKalibi} />
        </p>
        {icerik.dususCumlesi ? <p>{icerik.dususCumlesi}</p> : null}
        {icerik.ortakCumlesi ? <p>{icerik.ortakCumlesi}</p> : null}
        <p>{icerik.musteriCumlesi}</p>
        <p>{icerik.tarihCumlesi}</p>
      </CevapBolumu>

      {icerik.ilgili ? (
        <UyariKutusu baslik={icerik.ilgili.baslik}>
          <p className={stiller.kutuCumlesi}>{icerik.ilgili.cumle}</p>
          {icerik.ilgili.baglanti ? <SatirLinki baglanti={icerik.ilgili.baglanti} /> : null}
        </UyariKutusu>
      ) : null}

      {icerik.sonraki ? (
        <BilgiKutusu baslik={icerik.sonraki.baslik}>
          <SatirLinki baglanti={icerik.sonraki.baglanti} />
        </BilgiKutusu>
      ) : null}

      <div className={stiller.bolum}>
        {/* İz zaten açıklamadır. Bu yüzden iz yalnız soru ve rapor eylemlerini sunar. */}
        <IzAdimlari baslik={icerik.izBasligi} adimlar={icerik.adimlar} ai={alanAi} />
        <p className={stiller.cumle}>{icerik.surumCumlesi}</p>
        <p className={stiller.cumle}>{icerik.surumAciklamasi}</p>
      </div>

      <section className={stiller.bolum} aria-labelledby="satir-kaynak-basligi">
        <AiBaslikSatiri ai={alanAi} varsayilanEylemler={UCLU_EYLEMLER}>
          <h2 id="satir-kaynak-basligi" className={stiller.altBaslik}>
            {icerik.kaynak.baslik}
          </h2>
        </AiBaslikSatiri>
        <p className={stiller.cumle}>{icerik.kaynak.cumle}</p>
        <p className={stiller.cumle}>{icerik.kaynak.numaraCumlesi}</p>
        <p className={stiller.cumle}>
          <TutarCumlesi
            deger={icerik.kaynak.odemeTutari}
            kalip={icerik.kaynak.odemeKalibi}
            vurgu={false}
            ai={satirAi([])}
          />
        </p>
        <p className={stiller.cumle}>{icerik.kaynak.tarihCumlesi}</p>
        {icerik.kaynak.katkiCumlesi ? (
          <p className={stiller.cumle}>{icerik.kaynak.katkiCumlesi}</p>
        ) : null}
        <p className={stiller.cumle}>{icerik.kaynak.donemCumlesi}</p>
      </section>
    </>
  );
}
