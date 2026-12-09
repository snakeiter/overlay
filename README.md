# Snkitr — overlay

Kod widżetów overlaya StreamElements dla kanału Snkitr. Pliki są publikowane przez GitHub Pages i wczytywane przez widżety w StreamElements.

| Plik | Widżet |
|---|---|
| `czat.js`, `czat.css` | czat |
| `alert.js`, `alert.css` | alert wpłaty |
| `cel.js`, `cel.css` | cel + top tygodnia |

## Zmiana kodu

1. Edytuj plik i zapisz zmianę (commit).
2. Odczekaj około minuty na publikację GitHub Pages.
3. W OBS odśwież źródło przeglądarki z overlayem.

## Kod do widżetu w StreamElements

HTML: `<div id="root"></div>` · CSS: pusty · JS: loader z `BASE = 'https://snakeiter.github.io/overlay/'` i `NAME` = `czat` / `alert` / `cel`.
