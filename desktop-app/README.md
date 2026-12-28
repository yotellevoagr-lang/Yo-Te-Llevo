# YO TE LLEVO — App de Escritorio (Windows PC)

Esta carpeta genera la versión instalable (`.exe`) y portable de **YO TE LLEVO** para PC Windows, **sin barra de navegador**, conectada en vivo a `https://yotellevo.cc/?source=twa` (se actualiza automáticamente cada vez que actualizás la web y reproduce el video de inicio `splash-desktop.mp4` apenas abre).

## Compilar desde GitHub Web (sin instalar nada en tu PC)
1. Entrá a tu repositorio → pestaña **Actions**.
2. Elegí **Build Desktop App (Windows PC)**.
3. Tocá **Run workflow** (elegí tu rama `principal2`) → **Run workflow**.
4. Cuando termine (~3 min), en **Artifacts** descargás **`yo-te-llevo-pc-windows`**, que contiene:
   - `YO-TE-LLEVO-Setup-1.0.0.exe` (instalador normal para Windows)
   - `YO-TE-LLEVO-Portable-1.0.0.exe` (ejecutable directo sin instalar)

## Compilar localmente (opcional)
```bash
npm install
npm run build:win
```
Los ejecutables quedan dentro de `desktop-app/dist/`.
