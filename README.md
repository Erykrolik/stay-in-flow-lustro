# Stay in Flow · Lustro

Przymierzalnia AR z bomberkami 3D, działa w przeglądarce (Safari na iPhonie i Macu, Chrome).
Kamera -> MediaPipe Pose (2D + 3D) -> szkielet kurtki w three.js nałożony na obraz.

- `live.js` – cała aplikacja (kolekcja w tablicy `JACKETS` na górze pliku)
- `models/` – modele kurtek (GLB) i grafiki PNG
- `mp/` – MediaPipe tasks-vision 1.3.0 i model pose_landmarker_lite
- `vendor/` – three.js 0.187.0

Obraz z kamery jest przetwarzany na urządzeniu i nigdzie nie jest wysyłany.
