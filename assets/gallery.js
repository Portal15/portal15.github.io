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
      dialog.className = 'gallery-dialog';
      dialog.setAttribute('aria-label', image.alt);

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'gallery-close';
      close.setAttribute('aria-label', 'סגירת תמונה');
      close.autofocus = true;
      close.onclick = () => dialog.close();

      const isBackdrop = (event) => {
        if (event.target !== dialog) return false;
        const { left, right, top, bottom } = dialog.getBoundingClientRect();
        return event.clientX < left || event.clientX >= right
          || event.clientY < top || event.clientY >= bottom;
      };
      let pressedBackdrop = false;
      dialog.onpointerdown = (event) => {
        pressedBackdrop = isBackdrop(event);
      };
      dialog.onclick = (event) => {
        if (pressedBackdrop && isBackdrop(event)) dialog.close();
      };

      dialog.append(close, image.cloneNode());
      document.body.append(dialog);
      dialog.onclose = () => { dialog.remove(); button.focus(); };
      dialog.showModal();
    };
  };
  image.src = source;
}
