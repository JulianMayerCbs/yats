// Zurück zur Zeiterfassung: offenes Hauptfenster nach vorn holen und dieses Fenster schließen, sonst dorthin wechseln
(() => {
  const back = () => {
    try {
      if (window.opener && !window.opener.closed && window.opener.location.origin === location.origin) {
        window.opener.focus();
        window.close();
        return;
      }
    } catch (e) { /* anderes Fenster – normal weiter */ }
    location.href = './';
  };
  document.getElementById('back').addEventListener('click', back);
  document.addEventListener('keydown', ev => { if (ev.altKey && ev.key === 'ArrowLeft') { ev.preventDefault(); back(); } });
})();
