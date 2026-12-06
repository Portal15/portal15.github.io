for (const figure of document.querySelectorAll('[data-slot]')) {
  const source = window.portfolioPhotos?.[figure.dataset.slot];
  if (!source) continue;
  const caption = figure.querySelector('figcaption');
  const image = new Image();
  image.alt = caption.textContent;
  image.onload = () => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'הגדלת תמונה · ' + image.alt);
    button.append(image);
    figure.querySelector('.empty').replaceWith(button);
    caption.hidden = false;
    button.onclick = () => {
      const dialog = document.createElement('dialog');
      dialog.setAttribute('aria-label', image.alt);
      const close = document.createElement('button');
      close.textContent = 'סגירה';
      close.onclick = () => dialog.close();
      dialog.append(close, image.cloneNode());
      document.body.append(dialog);
      dialog.onclose = () => { dialog.remove(); button.focus(); };
      dialog.showModal();
    };
  };
  image.src = source;
}
