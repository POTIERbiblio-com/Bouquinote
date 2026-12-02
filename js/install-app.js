const installButton = document.querySelector('[data-install-app]');
const installStatus = document.querySelector('[data-install-status]');
const standalone = window.matchMedia('(display-mode: standalone)');
let installPrompt;

function hideInstallButton() {
  installButton.parentElement.hidden = true;
  installStatus.hidden = true;
}

if (standalone.matches || navigator.standalone === true) {
  hideInstallButton();
} else {
  installButton.parentElement.hidden = false;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  installButton.addEventListener('click', async () => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      try {
        const { outcome } = await prompt.prompt();
        if (outcome === 'accepted') hideInstallButton();
        return;
      } catch {
        // Keep the browser menu instructions available if the prompt expires.
      }
    }
    installStatus.hidden = false;
  });
  window.addEventListener('appinstalled', hideInstallButton);
  standalone.addEventListener('change', event => {
    if (event.matches) hideInstallButton();
  });
}
