import { loadImage } from './ImageProcessor.js';
// Menangani pilih foto dari galeri dan ambil foto dari kamera HP.
export class PhotoEditor {
  constructor({ fileInput, cameraInput, onImage, onError }) {
    [fileInput, cameraInput].forEach(el => el.addEventListener('change', async () => {
      const file = el.files[0]; el.value = '';
      try { onImage(await loadImage(file)); } catch (e) { onError(e.message); }
    }));
  }
}
