if (document.body.hasAttribute('data-prototype')) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The demo remains usable online if the browser disables service workers.
    });
  }

  const button = document.querySelector('#install-app');
  let prompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    button.hidden = false;
  });
  button.addEventListener('click', async () => {
    button.hidden = true;
    if (prompt) await prompt.prompt();
    prompt = null;
  });
}
