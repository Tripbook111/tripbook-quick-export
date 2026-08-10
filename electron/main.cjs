const { app, BrowserWindow, Menu, ipcMain, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

let mainWindow = null;
let loadingRemote = false;

const configPath = () => path.join(app.getPath("userData"), "server-config.json");
const setupPath = path.join(__dirname, "setup.html");

const normalizeServerUrl = (value) => {
  const raw = String(value || "").trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("请输入完整地址，例如 http://192.168.1.20:8081");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("服务器地址只支持 http:// 或 https://");
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error("请只填写服务器地址和端口，不要附加页面路径");
  }
  return parsed.origin;
};

const readServerUrl = () => {
  try {
    const config = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    return normalizeServerUrl(config.serverUrl);
  } catch {
    return "";
  }
};

const writeServerUrl = (serverUrl) => {
  const normalized = normalizeServerUrl(serverUrl);
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), `${JSON.stringify({ serverUrl: normalized }, null, 2)}\n`, { mode: 0o600 });
  return normalized;
};

const showSetup = async (message = "") => {
  if (!mainWindow) return;
  loadingRemote = false;
  await mainWindow.loadFile(setupPath, { query: message ? { message } : {} });
};

const loadRemote = async (serverUrl) => {
  if (!mainWindow) return;
  loadingRemote = true;
  try {
    await mainWindow.loadURL(serverUrl);
  } catch {
    await showSetup("无法连接这台服务器，请检查电脑是否在公司内网、IP 地址和端口是否正确。");
  } finally {
    loadingRemote = false;
  }
};

const createMenu = () => {
  const template = [
    {
      label: "Quick Tour Proposal",
      submenu: [
        { role: "about" },
        {
          label: "服务器设置…",
          click: () => void showSetup(),
        },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "显示",
      submenu: [
        { role: "reload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "窗口",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { role: "front" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    title: "Quick Tour Proposal",
    backgroundColor: "#f4f7fb",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _description, validatedUrl, isMainFrame) => {
    if (!isMainFrame || !loadingRemote || errorCode === -3 || validatedUrl.startsWith("file:")) return;
    void showSetup("无法连接这台服务器，请检查电脑是否在公司内网、IP 地址和端口是否正确。");
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => { mainWindow = null; });

  const serverUrl = readServerUrl();
  if (serverUrl) void loadRemote(serverUrl);
  else void showSetup();
};

ipcMain.handle("qtp:get-server-url", (event) => {
  if (!event.senderFrame.url.startsWith("file:")) throw new Error("无权读取服务器设置");
  return readServerUrl();
});

ipcMain.handle("qtp:set-server-url", async (event, value) => {
  if (!event.senderFrame.url.startsWith("file:")) throw new Error("无权修改服务器设置");
  const serverUrl = writeServerUrl(value);
  await loadRemote(serverUrl);
  return serverUrl;
});

app.setName("Quick Tour Proposal");
app.whenReady().then(() => {
  createMenu();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
