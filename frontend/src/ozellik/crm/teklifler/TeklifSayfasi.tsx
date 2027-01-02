import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { teklifAdimiAdresi } from '../firsatlar/firsatAdresi';
import type { TFunction } from 'i18next';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { tarih } from '@/uygulama/bicim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { useSonBakilan } from '../arama/useSonBakilan';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { GonderimSonucu } from '../ortak/gonderim/GonderimSonucu';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { TEKLIF_ETIKETI } from '../ortak/model';
import { Bolum } from '../ortak/parcalar';
import { KayitYonetimi } from '../ortak/silme/KayitYonetimi';
import type { Teklif, TeklifDurumu } from '../sorgular';
import { FirsatOnerisi } from './FirsatOnerisi';
import { fiyatEngeli, FiyatsizUyarisi, tutarCumlesi, useEngelMetinleri } from './Paketler';
import { KararDuzeltme, KararOnayi } from './TeklifKarari';
import { hesapAciklamalari } from './hesapAciklamasi';
import paketStilleri from './Paketler.module.css';
import { TeklifHesabi } from './TeklifHesabi';
import { useTeklif, type TeklifModeli } from './useTeklif';

/** Durum düğmesinin yazısı. Her durumun anahtarı açık yazılır. Çeviri denetimi böyle ister. */
function eylemAdi(t: TFunction, durum: TeklifDurumu): string {
  switch (durum) {
    case 'gonderildi':
      return t('crm:teklif.durumEylemi.gonderildi');
    case 'kabul':
      return t('crm:teklif.durumEylemi.kabul');
    case 'red':
      return t('crm:teklif.durumEylemi.red');
    case 'taslak':
      return t('crm:teklif.durumEylemi.taslak');
  }
}

function Icerik({ teklif, model }: { teklif: Teklif; model: TeklifModeli }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const telefonda = useYerlesim() === 'telefon';
  const nedenKimligi = useId();
  // Fiyatı yazılmayan paket müşteriye gitmez, PDF ve yazdırma da kapanır. Yapılacak işi paketlerin üstündeki uyarı yazar.
  const engelli = fiyatEngeli(teklif);
  // Taslak düzeltilip yeniden kaydedilir. Gönderilen teklif değişmez, kopyalanır.
  const taslak = teklif.durum === 'taslak';
  const engelMetni = useEngelMetinleri(teklif, taslak ? 'taslak' : 'gonderildi');
  // Karar verilmiş teklifin web sayfası açık kalır. Kuralı sunucu uygular.
  const sayfaKapali = engelli && (taslak || teklif.durum === 'gonderildi');
  const durumNedeniKimligi = useId();
  const gonderildiKapali = engelli || model.epostaSirada;
  const durumNedeni =
    model.sonrakiDurumlar.includes('gonderildi') && gonderildiKapali
      ? engelli
        ? engelMetni.durum
        : t('crm:teklif.epostaSurerken')
      : null;
  const neden = engelli ? { 'aria-describedby': nedenKimligi } : {};
  return (
    <>
      <section className={stiller.yuzey} aria-label={t('crm:teklif.kod', { kod: teklif.kod })}>
        <div className={stiller.kayitBasligi}>
          <h2 className={stiller.kayitAdi}>{t('crm:teklif.kod', { kod: teklif.kod })}</h2>
          <DurumEtiketi durum={TEKLIF_ETIKETI[teklif.durum]} metin={teklif.durum_adi} />
          <KayitYonetimi
            duzenle={
              model.duzenlenebilir
                ? {
                    etiket: t('crm:teklif.duzenle'),
                    ac: model.duzenlemeyeGit,
                    engel: model.epostaSirada ? t('crm:teklif.gonderilirkenDuzenlenmez') : null,
                  }
                : model.duzenlemeEngeli
                  ? {
                      etiket: t('crm:teklif.duzenle'),
                      ac: model.duzenlemeyeGit,
                      engel: model.duzenlemeEngeli,
                    }
                  : null
            }
            silinmez={teklif.durum !== 'taslak'}
            sil={{
              tur: 'teklifler',
              kod: teklif.kod,
              ad: t('crm:teklif.kod', { kod: teklif.kod }),
              surum: teklif.surum,
              donus: teklifAdimiAdresi(teklif.firsat_kodu),
            }}
          />
        </div>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{t('crm:teklif.musteri', { kurum: teklif.kurum_adi })}</p>
          <p className={`${stiller.cumle} ${engelli ? stiller.yazdirmaz : ''}`}>
            {tutarCumlesi(t, teklif)}
          </p>
          <p className={stiller.ikincilCumle}>
            {t('crm:teklif.hazirlandi', { tarih: tarih(teklif.olusturma_tarihi) })}
          </p>
          <p className={stiller.ikincilCumle}>
            {teklif.gecerlilik_tarihi
              ? t('crm:teklif.gecerlilik', { tarih: tarih(teklif.gecerlilik_tarihi) })
              : t('crm:teklif.gecerlilikYok')}
          </p>
        </div>
        <Link
          to={`/crm/firsatlar/${teklif.firsat_kodu}`}
          className={`${stiller.kayitBaglantisi} ${stiller.yazdirmaz}`}
        >
          {t('crm:teklif.firsatiAcin', { ad: teklif.firsat_adi })}
        </Link>
        {teklif.kaynak_teklif ? (
          <Link
            to={`/crm/teklifler/${teklif.kaynak_teklif}`}
            className={`${stiller.kayitBaglantisi} ${stiller.yazdirmaz}`}
          >
            {t('crm:teklif.kaynak', { kod: teklif.kaynak_teklif })}
          </Link>
        ) : null}
        {model.kopyalanabilir ? (
          <EylemSatiri>
            <IkincilDugme onClick={model.kopyalamayaGit}>{t('crm:teklif.kopyala')}</IkincilDugme>
          </EylemSatiri>
        ) : null}
      </section>

      <div className={stiller.yazdirmaz}>
        <FirsatOnerisi model={model} />
      </div>

      {teklif.eposta_gonderimi ? (
        <div className={stiller.yazdirmaz}>
          <Bolum baslik={t('crm:teklif.epostaBasligi')}>
            <GonderimSonucu gonderim={teklif.eposta_gonderimi} />
          </Bolum>
        </div>
      ) : null}

      <Bolum
        baslik={
          teklif.sunum === 'secenek'
            ? t('crm:teklif.paketlerBasligi')
            : t('crm:teklif.kalemlerBasligi')
        }
      >
        {teklif.durum === 'taslak' || engelli ? (
          <FiyatsizUyarisi
            hesap={teklif}
            kayit={teklif.durum === 'taslak' ? 'taslak' : 'gonderildi'}
          />
        ) : null}
        {engelli ? (
          <p className={`${stiller.cumle} ${paketStilleri.yalnizYazdir}`} data-yazdirma="yalniz">
            {t('crm:teklif.fiyatsiz.yazdirilmaz')}
          </p>
        ) : null}
        {/* Müşteriye hazır olmayan fiyat, tarayıcının kendi yazdırma komutuyla da kâğıda çıkmaz. */}
        <div
          className={engelli ? stiller.yazdirmaz : undefined}
          data-yazdirma={engelli ? 'yok' : undefined}
        >
          <TeklifHesabi hesap={teklif} secilenPaket={teklif.secilen_paket} />
        </div>
        {hesapAciklamalari(t, ORNEK_VERI_ETKIN).map((cumle) => (
          <p key={cumle} className={stiller.ikincilCumle}>
            {cumle}
          </p>
        ))}
      </Bolum>

      <div className={`${stiller.yazdirmaz} ${stiller.sayfa}`}>
        <Bolum baslik={t('crm:teklif.durumBasligi')}>
          {durumNedeni ? (
            <p id={durumNedeniKimligi} className={stiller.cumle}>
              {durumNedeni}
            </p>
          ) : null}
          <EylemSatiri>
            {/* Taslak teklifte ana iş e-postayla göndermektir. Sonra ana iş müşterinin cevabıdır. */}
            {model.sonrakiDurumlar.map((durum, sira) =>
              sira === 0 && teklif.durum !== 'taslak' ? (
                <SabitAnaEylem key={durum}>
                  <AnaDugme loading={model.bekliyor} onClick={() => model.durumDegistir(durum)}>
                    {eylemAdi(t, durum)}
                  </AnaDugme>
                </SabitAnaEylem>
              ) : (
                <IkincilDugme
                  key={durum}
                  {...(durum === 'gonderildi' && durumNedeni
                    ? { 'aria-describedby': durumNedeniKimligi }
                    : {})}
                  disabled={model.bekliyor || (durum === 'gonderildi' && gonderildiKapali)}
                  onClick={() => model.durumDegistir(durum)}
                >
                  {eylemAdi(t, durum)}
                </IkincilDugme>
              ),
            )}
          </EylemSatiri>
          {/* Durumu değiştiremeyen kullanıcı düğmelerin yerine tek cümle okur. */}
          {model.izin.hazir && !model.izin.teklifDurumuDegistirebilir ? (
            <p className={stiller.cumle}>{t('crm:izin.teklifDegistiremez')}</p>
          ) : null}
          <IslemDurumu sonuc={model.sonuc} hata={model.karar ? null : model.hata} />
          <KararOnayi teklif={teklif} model={model} />
          <KararDuzeltme teklif={teklif} model={model} />
        </Bolum>
        <Bolum baslik={t('crm:teklif.ciktiBasligi')}>
          {engelli ? (
            <p id={nedenKimligi} className={stiller.cumle}>
              {engelMetni.dugmeler}
            </p>
          ) : null}
          <EylemSatiri>
            {/* E-posta göndermek kayda yazmaktır. Yazamayan kullanıcı bu düğmeyi görmez. */}
            {!model.izin.yazabilir ? null : teklif.durum === 'taslak' ? (
              <SabitAnaEylem>
                {/* Telefonda düğme alt çubuktadır. Kapalı düğmenin nedeni ilk ekranda da okunur. */}
                {engelli && telefonda ? <p className={stiller.cumle}>{engelMetni.cubuk}</p> : null}
                <AnaDugme
                  {...neden}
                  disabled={model.epostaSirada || engelli}
                  onClick={() => void gezin({ to: model.epostaAdresi })}
                >
                  {t('crm:eposta.teklifiGonder')}
                </AnaDugme>
              </SabitAnaEylem>
            ) : (
              <IkincilDugme
                {...neden}
                disabled={model.epostaSirada || engelli}
                onClick={() => void gezin({ to: model.epostaAdresi })}
              >
                {t('crm:eposta.teklifiGonder')}
              </IkincilDugme>
            )}
            <IkincilDugme
              {...neden}
              loading={model.pdfBekliyor}
              disabled={engelli}
              onClick={() => void model.pdfIndir()}
            >
              {t('crm:eposta.pdfIndir')}
            </IkincilDugme>
            <IkincilDugme {...neden} disabled={engelli} onClick={() => window.print()}>
              {t('crm:teklif.yazdir')}
            </IkincilDugme>
            {/* Bağlantı oluşturmak kayda yazmaktır. Yazamayan kullanıcı bu düğmeyi görmez. */}
            {model.izin.yazabilir ? (
              <IkincilDugme
                {...neden}
                loading={model.baglantiBekliyor}
                disabled={engelli}
                onClick={() => void model.baglantiyiKopyala()}
              >
                {t('crm:teklif.baglantiKopyala')}
              </IkincilDugme>
            ) : null}
          </EylemSatiri>
          {/* PDF hatası, basılan düğmenin yanında yazar. */}
          <IslemDurumu sonuc={null} hata={model.pdfHatasi} />
          <p className={stiller.ikincilCumle}>{t('crm:teklif.yazdirAciklama')}</p>
          {model.baglanti ? (
            <div className={stiller.cumleler} data-bolum="teklif-baglantisi">
              {/* Bağlantının hangi güne kadar çalıştığını sunucu söyler. */}
              <p className={stiller.cumle}>
                {!sayfaKapali
                  ? model.baglanti.cumle
                  : taslak
                    ? t('crm:teklif.fiyatsiz.sayfaKapali')
                    : t('crm:teklif.fiyatsiz.sayfaKapaliGonderildi')}
              </p>
              <p className={stiller.cumle}>
                {model.baglanti.acilma_cumlesi ?? t('crm:teklif.baglantiAcilmadi')}
              </p>
              {/* Kapalı sayfa müşteride açılmaz. Adresi ve bağlantısı da görünmez. */}
              {sayfaKapali ? null : (
                <>
                  <p className={stiller.ikincilCumle}>{t('crm:teklif.baglantiAdresi')}</p>
                  <p className={stiller.ucAdresi}>{model.baglanti.adres}</p>
                  {ORNEK_VERI_ETKIN ? (
                    <p className={stiller.ikincilCumle}>{t('crm:teklif.baglantiOrnekVeri')}</p>
                  ) : null}
                  {/* Örnek veride sunucu yoktur. O zaman sayfayı uygulamanın kendisi açar. */}
                  {ORNEK_VERI_ETKIN ? (
                    <Link to={model.baglanti.yol} className={stiller.kayitBaglantisi}>
                      {t('crm:teklif.baglantiAc')}
                    </Link>
                  ) : (
                    <a
                      href={model.baglanti.adres}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={stiller.kayitBaglantisi}
                    >
                      {t('crm:teklif.baglantiAc')}
                    </a>
                  )}
                </>
              )}
              {model.izin.yazabilir ? (
                <EylemSatiri>
                  <IkincilDugme disabled={model.baglantiBekliyor} onClick={model.baglantiyiIptalEt}>
                    {t('crm:teklif.baglantiIptal')}
                  </IkincilDugme>
                </EylemSatiri>
              ) : null}
            </div>
          ) : model.izin.yazabilir ? (
            <p className={stiller.ikincilCumle}>{t('crm:teklif.baglantiYok')}</p>
          ) : null}
          <IslemDurumu sonuc={model.baglantiSonucu} hata={model.baglantiHatasi} />
          {model.izin.saltOkur ? (
            <p className={stiller.cumle}>{t('crm:izin.teklifGonderemez')}</p>
          ) : null}
        </Bolum>
      </div>
    </>
  );
}

function TeklifGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useTeklif(kod);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={
        model.teklif
          ? { adres: teklifAdimiAdresi(model.teklif.firsat_kodu), metin: t('crm:geri.firsat') }
          : { adres: '/crm/firsatlar', metin: t('crm:geri.firsatlar') }
      }
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.teklif ? <Icerik teklif={model.teklif} model={model} /> : null}
    </KayitSayfasi>
  );
}

/**
 * Bir teklifin sayfası. Bu adres müşteriyle paylaşılacak teklifin bağlantısıdır.
 * Kullanıcı teklifi tarayıcının yazdırma penceresinden PDF olarak kaydeder.
 */
export default function TeklifSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.teklifKodu ?? '';
  useSonBakilan('teklif', kod);
  return <TeklifGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
