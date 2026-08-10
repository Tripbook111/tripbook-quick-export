const form = document.querySelector("#setup-form");
const input = document.querySelector("#server-url");
const button = document.querySelector("#connect-button");
const message = document.querySelector("#message");

const showMessage = (value) => {
  message.textContent = value || "";
  message.classList.toggle("visible", Boolean(value));
};

const params = new URLSearchParams(window.location.search);
showMessage(params.get("message") || "");

window.quickExportDesktop.getServerUrl().then((serverUrl) => {
  input.value = serverUrl || "";
  input.focus();
}).catch(() => input.focus());

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage("");
  button.disabled = true;
  button.textContent = "正在连接…";
  try {
    await window.quickExportDesktop.setServerUrl(input.value);
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error));
    button.disabled = false;
    button.textContent = "保存并连接";
  }
});
