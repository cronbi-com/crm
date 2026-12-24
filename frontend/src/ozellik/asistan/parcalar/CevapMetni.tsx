import stiller from './parcalar.module.css';

type Parca = { tur: 'paragraf'; metin: string } | { tur: 'liste'; satirlar: string[] };

/** Düz metni paragraflara ve listelere ayırır. `- ` ile başlayan satır liste öğesidir. */
function parcala(metin: string): Parca[] {
  const parcalar: Parca[] = [];
  let bosluk = true;
  for (const ham of metin.replace(/ ₺/g, '\u00a0₺').split('\n')) {
    const satir = ham.trim();
    const onceki = parcalar.at(-1);
    if (satir === '') {
      bosluk = true;
      continue;
    }
    if (satir.startsWith('- ')) {
      const oge = satir.slice(2).trim();
      if (onceki?.tur === 'liste') onceki.satirlar.push(oge);
      else parcalar.push({ tur: 'liste', satirlar: [oge] });
    } else if (onceki?.tur === 'paragraf' && !bosluk) {
      onceki.metin += `\n${satir}`;
    } else {
      parcalar.push({ tur: 'paragraf', metin: satir });
    }
    bosluk = false;
  }
  return parcalar;
}

/** Asistanın cevap metni. Metin düz yazıdır, HTML olarak yorumlanmaz. */
export function CevapMetni({ metin }: { metin: string }) {
  return (
    <div className={stiller.cevapMetni}>
      {parcala(metin).map((p, i) =>
        p.tur === 'liste' ? (
          <ul key={i}>
            {p.satirlar.map((s, j) => (
              <li key={j}>{s}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{p.metin}</p>
        ),
      )}
    </div>
  );
}
