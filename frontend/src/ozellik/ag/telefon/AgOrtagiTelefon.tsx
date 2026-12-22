import { Link } from '@tanstack/react-router';
import { Tag } from 'antd';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi } from '@/uygulama/bicim';
import type { AgOrtagiEkrani } from '../useAgOrtagiEkrani';
import { KisiAvatari } from '../parcalar/KisiAvatari';
import stiller from './AgOrtagiTelefon.module.css';

/** Telefonda ilk açılışta görünen ay sayısı. */
const AY_PARCASI = 6;

/** Bakan kişiden bu kişiye giden yol. Ağaçtaki çizgilerle aynı görünür. */
function Yol({ ekran }: { ekran: AgOrtagiEkrani }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <nav className={stiller.yuzey} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('ag:ortakTelefon.yolBaslik')}
      </h2>
      <p className={stiller.ikincil}>{t('ag:ortakTelefon.yolAciklama')}</p>
      <ol className={stiller.yol}>
        {ekran.zincir.map((halka) => (
          <li key={halka.kod} className={stiller.halka}>
            <KisiAvatari basHarfler={halka.basHarfler} adGizli={false} kendisi={halka.kendisi} />
            {halka.kendisi ? (
              <Link to="/ag" className={stiller.halkaBaglantisi}>
                {halka.ad}
              </Link>
            ) : (
              <Link
                to="/ag/$ortakKodu"
                params={{ ortakKodu: halka.kod }}
                className={stiller.halkaBaglantisi}
              >
                {halka.ad}
              </Link>
            )}
          </li>
        ))}
        <li className={stiller.halka} aria-current="page">
          <KisiAvatari basHarfler={ekran.basHarfler} adGizli={false} kendisi={ekran.kendisi} />
          <span className={stiller.halkaSimdi}>
            <span className={stiller.halkaAdi}>{ekran.ad}</span>
            <span className={stiller.ikincil}>{t('ag:ortakTelefon.buSayfa')}</span>
          </span>
        </li>
      </ol>
    </nav>
  );
}

/**
 * Telefonda bir ağ ortağının ayrıntısı. Yalnız çizer. Başlık sayfadadır.
 * Kişinin bölümünde ve aylar bölümünde başlığın sağında AI düğmesi durur.
 */
export function AgOrtagiTelefon({ ekran }: { ekran: AgOrtagiEkrani }) {
  const { t } = useTranslation();
  const aylarKimligi = useId();
  const musterilerKimligi = useId();
  const [ayAdedi, setAyAdedi] = useState(AY_PARCASI);

  if (ekran.yukleniyor) return <YukleniyorDurumu metin={t('ag:ortak.yukleniyor')} />;
  if (ekran.yetkiYok) return <BosDurum baslik={t('ag:ortak.yetkiYok')} />;
  if (ekran.bulunamadi) return <BosDurum baslik={t('ag:ortak.bulunamadi')} />;
  if (ekran.hata) {
    return <HataDurumu aciklama={t('ag:hata.aciklama')} tekrarDene={ekran.tekrarDene} />;
  }

  const gorunenAylar = ekran.aylar.slice(0, ayAdedi);
  const dahaFazlaAy = ekran.aylar.length > ayAdedi;

  return (
    <div className={stiller.govde}>
      {ekran.zincir.length > 0 ? <Yol ekran={ekran} /> : null}

      <section
        className={stiller.yuzey}
        aria-label={ekran.ad ?? undefined}
        {...aiOznitelikleri('ag-kisisi', ekran.ai)}
      >
        <AiBaslikSatiri ai={ekran.ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.kimlik}>
            <KisiAvatari
              basHarfler={ekran.basHarfler}
              adGizli={false}
              kendisi={ekran.kendisi}
              boyut="buyuk"
            />
            <div className={stiller.adlar}>
              <h2 className={stiller.ad}>{ekran.ad}</h2>
              <div className={stiller.etiketler}>
                {ekran.seviyeEtiketi ? (
                  <Tag className={stiller.etiket} data-kendisi={ekran.kendisi || undefined}>
                    {ekran.seviyeEtiketi}
                  </Tag>
                ) : null}
                {ekran.turAdi ? <Tag className={stiller.etiket}>{ekran.turAdi}</Tag> : null}
              </div>
            </div>
          </div>
        </AiBaslikSatiri>
        <div className={stiller.cumleler}>
          {ekran.ustMetni ? <p className={stiller.vurgulu}>{ekran.ustMetni}</p> : null}
          {ekran.turMetni ? <p>{ekran.turMetni}</p> : null}
          {ekran.seviyeMetni ? <p>{ekran.seviyeMetni}</p> : null}
          {ekran.tutarlar.map((cumle) => (
            <p key={cumle.kalip}>
              <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={ekran.tutarAi} />
            </p>
          ))}
          {ekran.tutarGizliMetni ? (
            <p className={stiller.ikincil}>{ekran.tutarGizliMetni}</p>
          ) : null}
        </div>
      </section>

      <section className={stiller.yuzey} aria-labelledby={aylarKimligi}>
        {/* Aylar görünüyorsa bölümün AI düğmesi başlığın sağında durur. */}
        <AiBaslikSatiri
          ai={ekran.ozetAi}
          varsayilanEylemler={UCLU_EYLEMLER}
          acik={!ekran.aylarMetni}
        >
          <h2 id={aylarKimligi} className={stiller.bolumBasligi}>
            {t('ag:ortak.aylarBaslik')}
          </h2>
        </AiBaslikSatiri>
        {ekran.aylarMetni ? (
          <p className={stiller.ikincil}>{ekran.aylarMetni}</p>
        ) : (
          <>
            <p className={stiller.ikincil}>{t('ag:ortakTelefon.aylarAciklama')}</p>
            <ul className={stiller.aylar}>
              {gorunenAylar.map((a) => (
                <li key={a.ay} className={stiller.ay}>
                  <TutarCumlesi kalip={a.kalip} deger={a.deger} ai={ekran.ozetAi} />
                </li>
              ))}
            </ul>
            {dahaFazlaAy ? (
              <div className={stiller.dahaFazla}>
                <p className={stiller.ikincil}>
                  {t('ag:ortakTelefon.gosterilenAy', {
                    toplam: sayi(ekran.aylar.length),
                    gorunen: sayi(gorunenAylar.length),
                  })}
                </p>
                <IkincilDugme onClick={() => setAyAdedi((n) => n + AY_PARCASI)}>
                  {t('ag:ortakTelefon.dahaFazlaAy')}
                </IkincilDugme>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className={stiller.yuzey} aria-labelledby={musterilerKimligi}>
        <h2 id={musterilerKimligi} className={stiller.bolumBasligi}>
          {ekran.musterilerBasligi}
        </h2>
        {ekran.musteriMetni ? <p>{ekran.musteriMetni}</p> : null}
        {ekran.musteriler.length > 0 ? (
          <ul className={stiller.musteriler}>
            {ekran.musteriler.map((musteri) => (
              <li key={musteri} className={stiller.musteri}>
                {musteri}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
