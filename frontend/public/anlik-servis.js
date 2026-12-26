/*
 * Anlık bildirimin servis çalışanı. CRM kapalıyken bildirimi bu dosya gösterir.
 *
 * Dosya yalnız iki iş yapar: gelen bildirimi gösterir ve basılınca ilgili kaydı açar.
 * Sayfanın isteklerine karışmaz ve hiçbir şeyi önbelleğe almaz. Kayıt kapsamı boş bir klasördür.
 * CRM'in kök yolu kayıt adresinde yazar: `anlik-servis.js?kok=/panel/crm`.
 */
const kok = (() => {
  const deger = new URL(self.location.href).searchParams.get('kok') ?? '/crm';
  return /^\/(?![/\\])[^\\]*$/.test(deger) ? deger.replace(/\/+$/, '') : '/crm';
})();

/** Yalnız bu sitenin CRM adresi açılır. İletideki yol başka siteye götüremez. */
function adres(yol) {
  const hedef = new URL(kok + (typeof yol === 'string' ? yol : ''), self.location.origin);
  const icinde = hedef.pathname === kok || hedef.pathname.startsWith(`${kok}/`);
  return hedef.origin === self.location.origin && icinde
    ? hedef.href
    : new URL(kok, self.location.origin).href;
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (olay) => {
  let ileti = {};
  try {
    ileti = olay.data?.json() ?? {};
  } catch {
    // İçerik okunamazsa da bildirim gösterilir. Tarayıcı sessiz bildirime izin vermez.
  }
  olay.waitUntil(
    self.registration.showNotification(ileti.baslik || 'CRM bildirimi', {
      body: ileti.metin || 'CRM’de yeni bir bildiriminiz var.',
      tag: ileti.etiket,
      lang: 'tr',
      data: { yol: ileti.yol },
    }),
  );
});

self.addEventListener('notificationclick', (olay) => {
  olay.notification.close();
  const hedef = adres(olay.notification.data?.yol);
  olay.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pencereler) => {
      const acik = pencereler.find((pencere) => pencere.url === hedef);
      return acik ? acik.focus() : self.clients.openWindow(hedef);
    }),
  );
});
