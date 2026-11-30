// Meldet den Service Worker an (nur in der veröffentlichten Version, nicht in der StackBlitz-Vorschau)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Die bereits geladenen App-Dateien (JS, CSS) gleich mit speichern
        const urls = [
          '/',
          ...performance
            .getEntriesByType('resource')
            .map((e) => e.name)
            .filter((u) => u.startsWith(window.location.origin)),
        ];
        reg.active?.postMessage({ type: 'CACHE_URLS', urls });
      })
      .catch(() => {
        /* ohne Service Worker läuft die App trotzdem, nur nicht offline */
      });
  });
}
