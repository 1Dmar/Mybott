'use strict';

(() => {
  const image = document.getElementById('playerCardPreview');
  const status = document.getElementById('cardStatus');
  const oldGenerateButton = document.getElementById('refreshCard');
  if (!image || !status || !oldGenerateButton) return;

  image.removeAttribute('src');
  image.hidden = true;
  status.textContent = 'This is a fictional sample card. Every generated name, badge, and player statistic is randomized for the demo.';

  const notice = document.createElement('div');
  notice.className = 'demo-note';
  notice.textContent = 'DEMO PREVIEW · fictional player and randomly generated statistics · no real server data';
  oldGenerateButton.before(notice);

  const generateButton = oldGenerateButton.cloneNode(true);
  generateButton.id = 'refreshCard';
  generateButton.innerHTML = '<i class="bx bx-refresh"></i> Generate new random card';
  oldGenerateButton.replaceWith(generateButton);

  let previousPlayer = '';
  let previousObjectUrl = null;
  let requestId = 0;

  async function generateCard() {
    const currentRequest = ++requestId;
    generateButton.disabled = true;
    status.textContent = 'Creating a fictional player card with new sample stats…';
    try {
      const query = new URLSearchParams();
      if (previousPlayer) query.set('exclude', previousPlayer);
      const queryString = query.toString();
      const response = await fetch(`/api/demo/playercard${queryString ? `?${queryString}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('The demo player card could not be generated. Try again shortly.');
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('The demo returned an invalid player card image.');
      if (currentRequest !== requestId) return;

      if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
      previousObjectUrl = URL.createObjectURL(blob);
      image.src = previousObjectUrl;
      image.alt = 'Fictional Minecraft demo player card with randomized sample statistics';
      image.hidden = false;
      previousPlayer = response.headers.get('X-Player-Name') || '';
      status.textContent = `Showing ${previousPlayer || 'a sample player'} · all card details and statistics are fictional demo data.`;
    } catch (error) {
      if (currentRequest === requestId) status.textContent = error.message;
    } finally {
      if (currentRequest === requestId) generateButton.disabled = false;
    }
  }

  generateButton.addEventListener('click', generateCard);
  generateCard();
  window.addEventListener('pagehide', () => {
    if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
  }, { once: true });
})();
