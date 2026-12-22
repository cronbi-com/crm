import { Tag } from 'antd';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi as sayiYaz } from '@/uygulama/bicim';
import { SenaryoDurumu } from '../parcalar/SenaryoDurumu';
import { SenaryolarAkilliSuzgec, useSenaryoSuzgeci } from '../parcalar/SenaryolarSuzgeci';
import { useSenaryolarSayfasi, type SenaryoListeSatiri } from '../useSenaryolarSayfasi';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { senaryoAi } from '../ai';
import stiller from './telefon.module.css';

/** Denenen senaryolar. Telefonda her senaryo ayrı bir karttır. */
export default function SenaryolarTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const [suzgec, suzgeciDegistir] = useSenaryoSuzgeci();
  const g = useSenaryolarSayfasi(suzgec);

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-senaryolar:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-senaryolar:rotalar.${adresKimligi}.soru`)}
      />
      {g.durum === 'yukleniyor' ? <YukleniyorDurumu /> : null}
      {g.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-senaryolar:hata.yasakBaslik')} aciklama={g.mesaj} />
      ) : null}
      {g.durum === 'hata' ? <HataDurumu tekrarDene={g.tekrarDene} /> : null}
      {g.durum === 'bos' ? (
        <BosDurum
          baslik={t('yonetim-senaryolar:liste.bosBaslik')}
          aciklama={t('yonetim-senaryolar:liste.bosAciklama')}
        />
      ) : null}
      {g.durum === 'hazir' ? (
        <SenaryolarAkilliSuzgec suzgec={suzgec} uygula={suzgeciDegistir} />
      ) : null}
      {g.durum === 'hazir' && g.sayi === 0 ? (
        <BosDurum
          baslik={t('yonetim-senaryolar:liste.suzgecBosBaslik')}
          aciklama={t('yonetim-senaryolar:liste.suzgecBosAciklama')}
          eylem={
            <IkincilDugme onClick={() => suzgeciDegistir({})}>
              {t('yonetim-senaryolar:liste.temizle')}
            </IkincilDugme>
          }
        />
      ) : null}
      {g.durum === 'hazir' && g.sayi > 0 ? (
        <section className={stiller.bolum} aria-labelledby="senaryo-kartlari">
          <h2 id="senaryo-kartlari" className={stiller.bolumBasligi}>
            {t('yonetim-senaryolar:liste.tabloBasligi')}
          </h2>
          <p className={stiller.metin} aria-live="polite">
            {g.suzgecVar
              ? t('yonetim-senaryolar:liste.suzgecSayi', {
                  sayi: sayiYaz(g.sayi),
                  toplam: sayiYaz(g.toplam),
                })
              : t('yonetim-senaryolar:liste.sayi', { sayi: sayiYaz(g.sayi) })}
          </p>
          <ul className={stiller.liste}>
            {g.satirlar.map((s) => (
              <SenaryoKarti key={s.no} satir={s} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Senaryo kartı. Başlık bağlantıdır. AI düğmesi başlık satırının sağında durur. */
function SenaryoKarti({ satir }: { satir: SenaryoListeSatiri }) {
  const { t } = useTranslation();
  const ai = senaryoAi(t, satir.no, satir.baslik);
  return (
    <li
      className={stiller.kart}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <Link
          to="/yonetim/senaryolar/$no"
          params={{ no: satir.no }}
          className={stiller.kartBaglantisi}
        >
          <span className={stiller.baglantiBasligi}>{satir.baslik}</span>
        </Link>
      </AiBaslikSatiri>
      <div className={stiller.etiketler}>
        <Tag className={stiller.etiket} data-yon="notr" variant="filled">
          {t('yonetim-senaryolar:telefon.turEtiketi', { tur: satir.turAdi })}
        </Tag>
        <SenaryoDurumu durum={satir.durum} />
      </div>
      <p className={stiller.metin}>{satir.ozetCumlesi}</p>
    </li>
  );
}
