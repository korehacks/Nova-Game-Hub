const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

const revealItems = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      currentObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12 });
  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add('is-visible'));
}

const appFrame = document.querySelector('.app-frame');
const appPreview = document.querySelector('#appPreview');
const fullscreenButton = document.querySelector('#fullscreenPreview');
const focusButton = document.querySelector('#focusPreview');
const fullscreenIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" /></svg>';
const exitFullscreenIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5H3M21 8h-5V3M3 16h5v5m8-5h5v5" /></svg>';

fullscreenButton?.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement === appFrame) {
      await document.exitFullscreen();
    } else {
      await appFrame?.requestFullscreen();
      appPreview?.focus({ preventScroll: true });
    }
  } catch {
    fullscreenButton.title = 'Fullscreen is unavailable in this browser';
  }
});

document.addEventListener('fullscreenchange', () => {
  if (!fullscreenButton) return;
  const isFullscreen = document.fullscreenElement === appFrame;
  fullscreenButton.innerHTML = `${isFullscreen ? exitFullscreenIcon : fullscreenIcon}<span>${isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>`;
  fullscreenButton.title = isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen';
  fullscreenButton.setAttribute('aria-label', fullscreenButton.title);
});

focusButton?.addEventListener('click', () => {
  appPreview?.focus({ preventScroll: true });
  appPreview?.contentWindow?.focus();
  focusButton.classList.add('is-focused');
  focusButton.textContent = 'Input focused';
  focusButton.title = 'Use your keyboard or connected controller inside the app preview';
});

appPreview?.addEventListener('blur', () => {
  focusButton?.classList.remove('is-focused');
  if (focusButton) {
    focusButton.textContent = 'Focus preview';
    focusButton.title = 'Focus the preview for keyboard or controller input';
  }
});
