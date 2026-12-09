(() => {
  "use strict";
  const status = document.getElementById("extensionStatus");
  const openButton = document.getElementById("openAuditor");
  let connected = false;
  function setState(ok, version) {
    connected = ok;
    if (status) status.textContent = ok
      ? "🟢 Chrome extension connected" + (version ? " · v" + version : "")
      : "⚪ Chrome extension not detected — install it in Chrome to connect.";
    if (openButton) openButton.disabled = !ok;
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data || {};
    if (data.source === "ZTSA_EXTENSION" && data.type === "READY") setState(true, data.version);
    if (data.source === "ZTSA_EXTENSION" && data.type === "OPEN_RESULT" && !data.ok && status)
      status.textContent = "Extension connection lost. Reload this page and try again.";
  });
  setTimeout(() => { if (!connected) setState(false); }, 1200);
  if (openButton) openButton.addEventListener("click", () => {
    if (!connected) return;
    window.postMessage({source:"ZTSA_WEBSITE",type:"OPEN_AUDITOR"}, location.origin);
  });
})();