# YO TE LLEVO — App Android (TWA sin barra de Chrome + Widgets nativos)

Este proyecto Android nativo abre tu web oficial (`https://yotellevo.cc/?source=twa`) en **pantalla completa sin ninguna barra ni UI de Chrome**, se actualiza automáticamente cada vez que actualizás tu web, y agrega **3 widgets nativos reales** en la pantalla de inicio del celular (aparecen al mantener apretado el ícono de la app → **Widgets**):

1. **Próxima Salida** (`NextDepartureWidgetProvider`) — muestra destino, cuenta regresiva y precio desde `/api/pwa/widgets/proxima-salida?mode=data`.
2. **Clima del Destino** (`WeatherWidgetProvider`) — muestra temperatura real, estado del clima y consejo de Vali desde `/api/pwa/widgets/clima-destino?mode=data`.
3. **Accesos Rápidos** (`QuickActionsWidgetProvider`) — botones directos a *Salidas*, *Mis Viajes*, *Flyers* e *Inicio*.

---

## Paso 1: Generar tu clave de firma (keystore)

En tu computadora (o donde tengas Java instalado):

```bash
keytool -genkey -v -keystore yotellevo-release.jks \
  -alias yotellevo -keyalg RSA -keysize 2048 -validity 10000
```

> Guardá `yotellevo-release.jks` y sus contraseñas en un lugar seguro. **Nunca lo subas a GitHub.**

---

## Paso 2: Obtener la huella SHA-256 (clave para ocultar 100% de Chrome)

```bash
keytool -list -v -keystore yotellevo-release.jks -alias yotellevo | grep SHA256
```

Copiá el valor con formato `AA:BB:CC:...` (32 pares hexadecimales separados por `:`).

---

## Paso 3: Activar `/.well-known/assetlinks.json` en tu servidor

En Firebase App Hosting (o tus variables de entorno de producción), agregá:

```env
ANDROID_TWA_PACKAGE_NAME=cc.yotellevo.app
ANDROID_TWA_SHA256_FINGERPRINTS=AA:BB:CC:...:ZZ
```

*(Si subís la app a Google Play con Play App Signing, agregá también la huella SHA-256 de "Clave de firma de la app" de Play Console, separada por coma.)*

Verificá abriendo `https://yotellevo.cc/.well-known/assetlinks.json`: debe devolver JSON con `package_name: "cc.yotellevo.app"` y tu huella. Con eso verificado, **Chrome oculta automáticamente el 100% de su barra y controles**.

---

## Paso 4: Compilar el APK o AAB

Con Android Studio o línea de comandos (`android-twa/`):

```bash
# APK de prueba:
gradle assembleDebug

# APK de producción (para instalar directo):
gradle assembleRelease

# App Bundle (para subir a Google Play Store):
gradle bundleRelease
```

Los archivos generados quedan en:
- `android-twa/app/build/outputs/apk/debug/app-debug.apk`
- `android-twa/app/build/outputs/apk/release/app-release-unsigned.apk`
- `android-twa/app/build/outputs/bundle/release/app-release.aab`

*(Recordá que para firmar `release`, podés configurar `signingConfigs` en Android Studio → Build → Generate Signed Bundle / APK.)*
