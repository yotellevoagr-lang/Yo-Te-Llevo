const { app, BrowserWindow, shell, Menu, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

const START_URL = process.env.YTL_DESKTOP_URL || "https://yotellevo.cc/?source=twa";
const INTERNAL_HOSTS = new Set([
  "yotellevo.cc",
  "www.yotellevo.cc",
  "yo-te-llevo-staging--yo-te-llevo-1021c.us-central1.hosted.app",
  "accounts.google.com",
  "yo-te-llevo-1021c.firebaseapp.com",
]);

// Safe Chromium/V8 switches to reduce RAM & background CPU without disabling GPU acceleration
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=256");
app.commandLine.appendSwitch("disk-cache-size", String(50 * 1024 * 1024));
app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling,MediaRouter");
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");

let mainWindow = null;

// Single instance lock: focus existing window instead of opening duplicates
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function isInternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    return (
      INTERNAL_HOSTS.has(parsed.hostname) ||
      parsed.hostname.endsWith(".yotellevo.cc") ||
      parsed.hostname.endsWith(".firebaseapp.com")
    );
  } catch {
    return false;
  }
}

function showPerformanceMetrics() {
  if (!mainWindow) return;
  try {
    const metrics = app.getAppMetrics();
    let totalRamMb = 0;
    let totalCpuPct = 0;
    const lines = metrics.map((m) => {
      const ramMb = (m.memory?.workingSetSize || 0) / 1024;
      const cpuPct = m.cpu?.percentCPUUsage || 0;
      totalRamMb += ramMb;
      totalCpuPct += cpuPct;
      return `• ${m.type} (PID ${m.pid}): ${ramMb.toFixed(1)} MB RAM · ${cpuPct.toFixed(1)}% CPU`;
    });

    dialog
      .showMessageBox(mainWindow, {
        type: "info",
        title: "Rendimiento — YO TE LLEVO",
        message: `Total: ${totalRamMb.toFixed(1)} MB RAM · ${totalCpuPct.toFixed(1)}% CPU`,
        detail: `${lines.join("\n")}\n\nAtajos: Ctrl+Q para cerrar · Ctrl+Shift+P para volver a medir.`,
        buttons: ["OK"],
      })
      .catch(() => {});
  } catch {
    // ignore metrics error
  }
}

function buildOfflineHtml() {
  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>YO TE LLEVO — Sin conexión</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0d0b0f;
      color: #f8f5f2;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      text-align: center;
      padding: 24px;
    }
    .card {
      max-width: 420px;
      background: #18131a;
      border: 1px solid rgba(233, 82, 137, 0.35);
      border-radius: 20px;
      padding: 32px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    h1 { margin: 0 0 12px; font-size: 22px; }
    p { margin: 0 0 24px; color: #c8bcc4; line-height: 1.5; font-size: 14px; }
    button {
      background: #e95289;
      color: #fff;
      border: none;
      border-radius: 12px;
      padding: 12px 24px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { filter: brightness(1.1); }
  </style>
</head>
<body>
  <div class="card">
    <h1>No hay conexión a internet</h1>
    <p>Verificá tu red y volvé a intentar para abrir YO TE LLEVO.</p>
    <button onclick="location.href='${START_URL}'">Reintentar</button>
  </div>
</body>
</html>`)}`;
}

function createWindow() {
  const iconPath = path.join(__dirname, "icon.png");
  const hasIcon = fs.existsSync(iconPath);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: "#000000",
    autoHideMenuBar: true,
    title: "YO TE LLEVO",
    icon: hasIcon ? iconPath : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
      v8CacheOptions: "code",
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const showFallbackTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 2500);

  mainWindow.once("ready-to-show", () => {
    clearTimeout(showFallbackTimer);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // Open external sites (WhatsApp, Instagram, Facebook, Mercado Pago, etc.) in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternalUrl(url)) {
      return { action: "allow" };
    }
    shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isInternalUrl(url) && !url.startsWith("data:text/html")) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  mainWindow.webContents.on("before-input-event", (event, input) => {
    const key = typeof input.key === "string" ? input.key.toLowerCase() : "";
    if ((input.control || input.meta) && !input.shift && key === "q") {
      event.preventDefault();
      app.quit();
      return;
    }
    if ((input.control || input.meta) && input.shift && key === "p") {
      event.preventDefault();
      showPerformanceMetrics();
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _desc, validatedURL) => {
    // Ignore aborted navigations (-3)
    if (errorCode === -3) return;
    if (validatedURL && validatedURL.startsWith("http")) {
      mainWindow.loadURL(buildOfflineHtml()).catch(() => {});
    }
  });

  let launchUrl = START_URL;
  try {
    const userDataDir = app.getPath("userData");
    const firstLaunchFlagPath = path.join(userDataDir, "intro-video-seen.flag");
    if (!fs.existsSync(firstLaunchFlagPath)) {
      fs.mkdirSync(userDataDir, { recursive: true });
      fs.writeFileSync(firstLaunchFlagPath, String(Date.now()), "utf8");
      const parsed = new URL(START_URL);
      if (!parsed.searchParams.has("first_launch")) {
        parsed.searchParams.set("first_launch", "1");
      }
      launchUrl = parsed.toString();
    }
  } catch {
    // Keep default launchUrl if userData is unavailable
  }

  mainWindow.loadURL(launchUrl).catch(() => {
    mainWindow.loadURL(buildOfflineHtml()).catch(() => {});
  });

  mainWindow.on("closed", () => {
    clearTimeout(showFallbackTimer);
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
