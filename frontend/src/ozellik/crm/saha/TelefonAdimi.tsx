import { Input } from 'antd';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { bicimle, birlestir, ayir, CEP_BICIMI, TelefonGirisi } from '@/katalog/TelefonGirisi';
import type { MukerrerKaydi } from '../sorgular';
import { AltAlan, Baglanti, Govde } from './Cerceve';
import { iletisimDurumu, type HizliKayitModeli } from './useHizliKayit';
import stiller from './saha.module.css';

/** Numara yazılırken "555 010 20 30" biçimini alır. İmleç ortadaysa biçim değişmez, imleç kaymaz. */
function yazarkenBicimle(deger: string, kimlik: string): string {
  const alan = document.getElementById(kimlik);
  const sonda = alan instanceof HTMLInputElement && alan.selectionStart === alan.value.length;
  if (!sonda || !deger.startsWith('+90')) return deger;
  const parca = ayir(deger);
  if (parca.eksikKod) return deger;
  const hane = parca.numara.replace(/\D/g, '');
  if (hane.startsWith('444') || hane.length > 10) return deger;
  const kumeler = [hane.slice(0, 3), hane.slice(3, 6), hane.slice(6, 8), hane.slice(8, 10)];
  return birlestir(bicimle({ ...parca, numara: kumeler.filter(Boolean).join(' ') }));
}

/** Kayıtlı müşteri bulundu: tek düğmeyle o kayda devam edilir. */
export function KayitliMusteri({
  liste,
  cumle,
  sec,
  dugmeAltta = false,
}: {
  liste: readonly MukerrerKaydi[];
  cumle: (ad: string) => string;
  sec: (kayit: MukerrerKaydi) => void;
  /** Tek kayıt bulununca "Bu kayda devam edin" ekranın altındaki ana düğmedir. */
  dugmeAltta?: boolean;
}) {
  const { t } = useTranslation();
  const [ilk] = liste;
  if (!ilk) return null;
  return (
    <div className={stiller.kayitli} data-parca="kayitli-musteri">
      <p className={stiller.vurgu}>{liste.length === 1 ? cumle(ilk.ad) : t('saha:kayitli.cok')}</p>
      {liste.length === 1 ? (
        <>
          <p className={stiller.yardim}>{ilk.aciklama}</p>
          {dugmeAltta ? null : (
            <IkincilDugme block className={stiller.dugme} onClick={() => sec(ilk)}>
              {t('saha:kayitli.devam')}
            </IkincilDugme>
          )}
        </>
      ) : (
        <ul className={stiller.dikey}>
          {liste.map((k) => (
            <li key={`${k.kayit_turu}:${k.kayit_kodu}`}>
              <IkincilDugme block className={stiller.dugme} onClick={() => sec(k)}>
                {t('saha:kayitli.sec', { ad: k.ad })}
              </IkincilDugme>
              <p className={stiller.yardim}>{k.aciklama}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Birinci adım: müşterinin numarası. Hane tamamlanınca sistem kayıtlı müşteriyi kendisi arar. */
export function TelefonAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const alanKimligi = useId();
  const durumKimligi = `${alanKimligi}-durum`;
  const [denetlendi, setDenetlendi] = useState(false);
  const [bekliyor, setBekliyor] = useState(false);
  const { taslak, iletisim, kayitlilar } = model;
  const telefonla = taslak.iletisim === 'telefon';
  const tek = kayitlilar.liste.length === 1 ? kayitlilar.liste[0] : undefined;

  /** Alanın hemen altındaki cümle. Yazarken yol gösterir, düğmeye basınca hatayı söyler. */
  function durumCumlesi(): { metin: string; hata: boolean } | null {
    const hata = denetlendi;
    switch (iletisim.tur) {
      case 'bos':
        if (!hata) return null;
        return { metin: t(telefonla ? 'saha:telefon.bos' : 'saha:eposta.bos'), hata };
      case 'eksik':
        return { metin: t('saha:telefon.kalan', { sayi: iletisim.kalan }), hata };
      case 'fazla':
        return { metin: t('saha:telefon.fazla', { sayi: iletisim.sayi }), hata: true };
      case 'yanlis':
        if (!telefonla) return hata ? { metin: t('saha:eposta.yanlis'), hata } : null;
        return { metin: t('saha:telefon.yanlis'), hata };
      case 'tamam':
        if (kayitlilar.araniyor)
          return {
            metin: t(telefonla ? 'saha:telefon.araniyor' : 'saha:eposta.araniyor'),
            hata: false,
          };
        if (kayitlilar.denetlenemedi)
          return { metin: t('saha:telefon.denetlenemedi'), hata: false };
        if (kayitlilar.liste.length > 0) return null;
        return { metin: t(telefonla ? 'saha:telefon.yeni' : 'saha:eposta.yeni'), hata: false };
    }
  }
  const cumle = durumCumlesi();

  async function surdur(olay: FormEvent) {
    olay.preventDefault();
    if (iletisim.tur !== 'tamam') {
      setDenetlendi(true);
      document.getElementById(alanKimligi)?.focus();
      return;
    }
    if (kayitlilar.araniyor) {
      // Kişi beklemeden bastı. Arama bitince akış kendiliğinden sürer. Kayıt bulunursa önce o gösterilir.
      if (bekliyor) return;
      setBekliyor(true);
      const bulunan = await kayitlilar.bekle();
      setBekliyor(false);
      if (bulunan.length === 0 && iletisimDurumu(model.guncel()).tur === 'tamam') {
        model.kartviziteGec(false);
      }
      return;
    }
    if (tek) model.kayitlaSurdur(tek);
    else if (kayitlilar.liste.length === 0) model.kartviziteGec(false);
  }

  function iletisimDegistir(yeni: 'telefon' | 'eposta') {
    setDenetlendi(false);
    model.degistir({ iletisim: yeni });
  }

  const alanOzellikleri = {
    id: alanKimligi,
    size: 'large' as const,
    className: stiller.alan,
    'data-ilk-odak': true,
    'aria-describedby': durumKimligi,
    'aria-invalid': cumle?.hata || undefined,
    status: cumle?.hata ? ('error' as const) : undefined,
  };

  return (
    <form className={stiller.adim} onSubmit={(olay) => void surdur(olay)} noValidate>
      <Govde baslik={t(telefonla ? 'saha:telefon.baslik' : 'saha:eposta.baslik')}>
        <div className={stiller.alanGrubu}>
          <label htmlFor={alanKimligi} className={stiller.etiket}>
            {t(telefonla ? 'saha:telefon.etiket' : 'saha:eposta.etiket')}
          </label>
          {telefonla ? (
            <TelefonGirisi
              key="telefon"
              {...alanOzellikleri}
              value={taslak.telefon}
              placeholder={CEP_BICIMI}
              enterKeyHint="next"
              onChange={(deger) => model.degistir({ telefon: yazarkenBicimle(deger, alanKimligi) })}
            />
          ) : (
            <Input
              key="eposta"
              {...alanOzellikleri}
              value={taslak.eposta}
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={120}
              placeholder={t('saha:eposta.yerTutucu')}
              onChange={(olay) => model.degistir({ eposta: olay.target.value })}
            />
          )}
          <p
            id={durumKimligi}
            role="status"
            className={cumle?.hata ? stiller.hata : stiller.yardim}
            data-alan="durum"
          >
            {cumle?.metin}
          </p>
        </div>
        <div aria-live="polite">
          <KayitliMusteri
            liste={kayitlilar.liste}
            cumle={(ad) => t(telefonla ? 'saha:kayitli.telefon' : 'saha:kayitli.eposta', { ad })}
            sec={model.kayitlaSurdur}
            dugmeAltta
          />
        </div>
        {kayitlilar.liste.length > 0 ? (
          <IkincilDugme block className={stiller.dugme} onClick={() => model.kartviziteGec(true)}>
            {t('saha:kayitli.yeniAc')}
          </IkincilDugme>
        ) : (
          <div className={stiller.dikey}>
            <IkincilDugme
              block
              className={stiller.dugme}
              onClick={() => iletisimDegistir(telefonla ? 'eposta' : 'telefon')}
            >
              {t(telefonla ? 'saha:telefon.epostaIle' : 'saha:eposta.telefonIle')}
            </IkincilDugme>
            <Baglanti adres="/crm/adaylar/yeni">{t('saha:telefon.ayrintili')}</Baglanti>
          </div>
        )}
      </Govde>
      {kayitlilar.liste.length > 1 ? null : (
        <AltAlan>
          <AnaDugme htmlType="submit" block className={stiller.dugme} loading={bekliyor}>
            {t(tek ? 'saha:kayitli.devam' : 'saha:devam')}
          </AnaDugme>
        </AltAlan>
      )}
    </form>
  );
}
