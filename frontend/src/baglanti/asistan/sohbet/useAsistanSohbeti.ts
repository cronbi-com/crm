/**
 * Asistan sohbet kancası. Ant Design X 2 `useXChat` kancasını bizim portumuzla kullanır.
 *
 * Ekranlar `@ant-design/x-sdk` paketini içe aktarmaz. Ekranlar bu kancayı kullanır.
 * Kanca mesajları ekran biçiminde (`SohbetMesaji`) verir.
 * Mesajlar konuşma koduna göre saklanır. Çekmece kapanıp açılınca mesajlar kaybolmaz.
 */
import { useXChat } from '@ant-design/x-sdk';
import { useCallback, useEffect, useMemo } from 'react';
import { ApiHatasi } from '../../api/istemci';
import type { KipliSoru } from '../olaylar';
import type { AsistanAsamasi } from '../port';
import { useAsistanPortu } from '../saglayici';
import { bosCevap } from './cevap';
import { baskaOturumunIstekleriniKes, istekYuruyorMu, kayitliCalismaOku } from './istek';
import {
  ekranMesaji,
  mesajAnahtari,
  type SohbetGirdisi,
  type SohbetMesaji,
  type SohbetParcasi,
  type XSohbetMesaji,
} from './mesaj';
import { sohbetSaglayicisiAl } from './sohbetSaglayicisi';

export interface AsistanSohbeti {
  mesajlar: SohbetMesaji[];
  /** Bu konuşmada cevap bekleniyorsa doğrudur. */
  yukleniyor: boolean;
  /**
   * Süren çalışmanın aşaması. Çalışma yoksa `null` olur.
   * `bilinmiyor` sunucu henüz aşama bildirmedi demektir.
   */
  asama: AsistanAsamasi | 'bilinmiyor' | null;
  /** Soruyu sorar. Söz, cevap bitince ya da durunca çözülür. Hata fırlatmaz. */
  sor: (soru: KipliSoru) => Promise<void>;
  /** Süren cevabı durdurur. Cevap yoksa bir şey yapmaz. */
  durdur: () => void;
}

export interface AsistanSohbetiSecenekleri {
  /** Etkin konuşmanın kodu. Mesajlar bu koda göre saklanır. */
  konusmaKodu: string;
  /** Kullanıcı, proje ve rol anahtarı. Oturum yoksa `null` olur. */
  oturum: string | null;
  /** Konuşmalar bu oturuma aitse doğrudur. Yanlışsa yarım çalışma sürdürülmez. */
  hazir: boolean;
  /** Kullanıcı durdurunca mesaja yazılan cümle. */
  durdurulduMetni: string;
  /**
   * Konuşma koduna göre SDK mesaj deposunu okur. `useAsistanKonusmalari` verir.
   * Kanca gösterdiği mesajların bu konuşmanın deposundan geldiğini bununla denetler.
   */
  mesajDeposuOku: (konusmaKodu: string) => unknown;
}

/** Sayfa yenilenince yarım çalışma bir kez sürdürülür. Anahtar oturumdur. */
const surdurulenOturumlar = new Set<string>();

function bekleyenCevap(girdi: Partial<SohbetGirdisi>): XSohbetMesaji {
  const cevap = girdi.devam?.cevap ?? bosCevap();
  const kip = girdi.devam?.kip ?? girdi.soru?.kip ?? 'sor';
  return { anahtar: mesajAnahtari(), role: 'assistant', content: cevap.metin, kip, cevap };
}

/** SDK'nın kendi verdiği kimlik biçimi. Her kanca örneği bu sayıyı 0'dan başlatır. */
const SDK_KIMLIGI = /^msg_\d+$/;
let tasimaSayaci = 0;

export function useAsistanSohbeti({
  konusmaKodu,
  oturum,
  hazir,
  durdurulduMetni,
  mesajDeposuOku,
}: AsistanSohbetiSecenekleri): AsistanSohbeti {
  const port = useAsistanPortu();
  const saglayici = sohbetSaglayicisiAl(port, konusmaKodu);
  const sohbet = useXChat<XSohbetMesaji, XSohbetMesaji, SohbetGirdisi, SohbetParcasi>({
    provider: saglayici,
    conversationKey: konusmaKodu,
    requestPlaceholder: (girdi) => bekleyenCevap(girdi),
    requestFallback: (girdi, { error, messageInfo }) => {
      const onceki: XSohbetMesaji = messageInfo?.message ?? bekleyenCevap(girdi);
      const durduruldu = error.name === 'AbortError';
      const hataMetni = durduruldu
        ? durdurulduMetni
        : error instanceof ApiHatasi
          ? error.mesaj
          : undefined;
      return { ...onceki, role: 'assistant', ...(hataMetni ? { hataMetni } : {}) };
    },
  });
  const { onRequest, messages, abort, setMessages } = sohbet;

  /*
   * `useXChat` konuşma kodu değişince mesaj deposunu bir ya da iki çizim sonra değiştirir.
   * O arada gösterilen mesajlar önceki konuşmanın olabilir. Örneğin önceki kişinin mesajları.
   * Bu yüzden mesajlar yalnız bu konuşmanın deposundan geliyorsa gösterilir.
   */
  const senkron = mesajDeposuOku(konusmaKodu) === messages;
  const mesajlar = useMemo(() => (senkron ? messages.map(ekranMesaji) : []), [senkron, messages]);

  /*
   * Mesaj deposu konuşma başına kalıcıdır. Ama SDK kimliği her kanca örneğinde 0'dan sayılır.
   * Panel yeniden kurulunca yeni mesaj eski mesajla aynı kimliği alabilir.
   * Bu yüzden istekten hemen önce eski SDK kimlikleri yeni ve tekrar etmeyen kimliklere taşınır.
   * İstek yürümüyorken bu güvenlidir. Ekran kimliği değil anahtarı kullanır. Görünüm değişmez.
   */
  const kimlikleriTasi = useCallback(() => {
    setMessages((liste) =>
      liste.map((m) => {
        if (!SDK_KIMLIGI.test(String(m.id))) return m;
        tasimaSayaci += 1;
        return { ...m, id: `eski_${tasimaSayaci}` };
      }),
    );
  }, [setMessages]);
  const suren = mesajlar.find((m) => m.durum === 'bekliyor');

  // Kullanıcı, proje ya da rol değişince önceki oturumun isteği kesilir.
  useEffect(() => baskaOturumunIstekleriniKes(oturum), [oturum]);

  const sor = useCallback(
    async (soru: KipliSoru) => {
      if (saglayici.istek.isRequesting) return;
      kimlikleriTasi();
      onRequest({ soru, oturum });
      await saglayici.istek.asyncHandler;
    },
    [kimlikleriTasi, onRequest, oturum, saglayici],
  );

  // Depo bu konuşmanın deposu olmadan yarım çalışma sürdürülmez.
  // Böylece sürdürülen cevap başka konuşmanın deposuna yazılmaz.
  useEffect(() => {
    if (!senkron || !port.calisma || !oturum || !hazir) return;
    if (surdurulenOturumlar.has(oturum) || istekYuruyorMu()) return;
    surdurulenOturumlar.add(oturum);
    const kayit = kayitliCalismaOku(oturum);
    if (!kayit) return;
    kimlikleriTasi();
    onRequest({ devam: kayit, oturum });
  }, [port, oturum, hazir, onRequest, senkron, kimlikleriTasi]);

  return {
    mesajlar,
    yukleniyor: suren !== undefined,
    asama: suren ? (suren.cevap?.asama ?? 'bilinmiyor') : null,
    sor,
    durdur: abort,
  };
}
