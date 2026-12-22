/**
 * Asistan konuşmaları kancası. Ant Design X 2 `useXConversations` kancasını kullanır.
 *
 * Konuşma listesi `useXConversations` içinde yönetilir. Konuşma açılır, seçilir ve silinir.
 * Liste her değişiklikte ekranın kalıcı deposuna da yazılır. Depo oturuma göre ayrılır.
 * Oturum kullanıcı, proje ve rolden oluşur. Oturum değişince liste depodan yeniden okunur.
 * Böylece ortak cihazda sonraki kişi önceki kişinin konuşmalarını görmez.
 */
import { useXConversations, type ConversationData } from '@ant-design/x-sdk';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useAsistanPortu } from '../saglayici';
import { sohbetSaglayicisiBirak } from './sohbetSaglayicisi';

/** Kalıcı depodaki konuşma kaydı. Mesajlar burada durmaz. */
export interface KonusmaKaydi {
  kimlik: string;
  /** Konuşmanın sıra numarası. Başlık yoksa "Konuşma 2" gibi ad için kullanılır. */
  no: number;
  /** İlk sorudan gelen başlık. */
  baslik?: string;
}

export interface KonusmaListesi {
  konusmalar: KonusmaKaydi[];
  aktif: string;
}

export interface KaliciKonusmaDurumu extends KonusmaListesi {
  /** Listenin ait olduğu oturum. Örnek: `murat@ornek.test|istoc|sahip`. */
  oturum: string | null;
}

let sayac = 0;
/** Yeni konuşma kodu verir. Kodlar sayfa açık kaldıkça tekrar etmez. Rastgele değer kullanılmaz. */
export function yeniKonusmaKodu(): string {
  sayac += 1;
  return `konusma-${sayac}`;
}

function veriye(k: KonusmaKaydi): ConversationData {
  return { key: k.kimlik, no: k.no, ...(k.baslik ? { label: k.baslik } : {}) };
}

function kayda(v: ConversationData): KonusmaKaydi {
  const no = typeof v.no === 'number' ? v.no : 1;
  return {
    kimlik: v.key,
    no,
    ...(typeof v.label === 'string' ? { baslik: v.label } : {}),
  };
}

export interface AsistanKonusmalari extends KonusmaListesi {
  sec: (kimlik: string) => void;
  /** Yeni konuşma açar ve onu seçer. */
  yeni: () => void;
  /** Konuşmayı siler. Süren cevap kesilir. Son konuşma silinirse yeni boş konuşma açılır. */
  sil: (kimlik: string) => void;
  /** Konuşmanın başlığı yoksa verilen başlığı yazar. */
  baslikVer: (kimlik: string, baslik: string) => void;
  /** Konuşmanın SDK mesaj deposunu okur. Yalnız `useAsistanSohbeti` kullanır. */
  mesajDeposuOku: (kimlik: string) => unknown;
}

export function useAsistanKonusmalari({
  kayit,
  kaydet,
}: {
  kayit: KaliciKonusmaDurumu;
  kaydet: (liste: KonusmaListesi) => void;
}): AsistanKonusmalari {
  const port = useAsistanPortu();
  const x = useXConversations({
    defaultConversations: kayit.konusmalar.map(veriye),
    defaultActiveConversationKey: kayit.aktif,
  });
  const { setConversations, setActiveConversationKey, getConversation } = x;

  // Oturum değişince depo yeni oturumun listesini verir. Liste depodan yeniden okunur.
  const sonOturum = useRef(kayit.oturum);
  useEffect(() => {
    if (sonOturum.current === kayit.oturum) return;
    sonOturum.current = kayit.oturum;
    setConversations(kayit.konusmalar.map(veriye));
    setActiveConversationKey(kayit.aktif);
  }, [kayit, setConversations, setActiveConversationKey]);

  const yaz = useCallback(
    (liste: ConversationData[], aktif: string) => {
      setConversations(liste);
      setActiveConversationKey(aktif);
      kaydet({ konusmalar: liste.map(kayda), aktif });
    },
    [kaydet, setConversations, setActiveConversationKey],
  );

  const liste = x.conversations;
  const aktif = x.activeConversationKey;

  const sec = useCallback(
    (kimlik: string) => {
      if (getConversation(kimlik)) yaz(liste, kimlik);
    },
    [getConversation, liste, yaz],
  );

  const yeni = useCallback(() => {
    const kod = yeniKonusmaKodu();
    const no = Math.max(0, ...liste.map((k) => kayda(k).no)) + 1;
    yaz([...liste, { key: kod, no }], kod);
  }, [liste, yaz]);

  const sil = useCallback(
    (kimlik: string) => {
      sohbetSaglayicisiBirak(port, kimlik);
      const kalan = liste.filter((k) => k.key !== kimlik);
      if (kalan.length === 0) {
        const kod = yeniKonusmaKodu();
        yaz([{ key: kod, no: 1 }], kod);
        return;
      }
      yaz(kalan, kimlik === aktif ? (kalan.at(-1)?.key ?? aktif) : aktif);
    },
    [aktif, liste, port, yaz],
  );

  const baslikVer = useCallback(
    (kimlik: string, baslik: string) => {
      const k = getConversation(kimlik);
      if (!k || typeof k.label === 'string') return;
      yaz(
        liste.map((v) => (v.key === kimlik ? { ...v, label: baslik } : v)),
        aktif,
      );
    },
    [aktif, getConversation, liste, yaz],
  );

  const konusmalar = useMemo(() => liste.map(kayda), [liste]);
  return { konusmalar, aktif, sec, yeni, sil, baslikVer, mesajDeposuOku: x.getMessages };
}
