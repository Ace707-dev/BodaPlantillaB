const photoUploadAvailability = (() => {
  let lastStatus;
  let pending;

  function check(api, refresh = false) {
    if (pending) return pending;
    if (lastStatus && !refresh) return Promise.resolve(lastStatus);

    lastStatus = undefined;
    pending = fetch(`${api}/health`, { signal: AbortSignal.timeout(80_000), cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        const { timestamp, photoUpload } = await response.json();
        if (!['scheduled', 'open', 'closed', 'unavailable'].includes(photoUpload?.phase)) return null;
        lastStatus = { ...photoUpload, timestamp };
        return lastStatus;
      })
      .catch(() => null)
      .finally(() => { pending = undefined; });
    return pending;
  }

  function openingMessage(opensAt) {
    const date = new Date(opensAt);
    if (!opensAt || !Number.isFinite(date.getTime())) return 'La subida de fotos aún está cerrada.';
    const formatted = new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'America/Mexico_City'
    }).format(date);
    return `Podrás subir fotos a partir del ${formatted}, hora de Ciudad de México.`;
  }

  function atOpening(status, callback) {
    if (status?.phase !== 'scheduled') return;
    const delay = Date.parse(status.opensAt) - Date.parse(status.timestamp) + 750;
    if (delay > 0 && delay < 2_147_483_647) setTimeout(callback, delay);
  }

  return { check, openingMessage, atOpening };
})();
