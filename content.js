(() => {
  "use strict";
  const SITE_ORIGIN = "https://websitelive.aisecureclouds.com";
  function announceReady() {
    window.postMessage({
      source: "ZTSA_EXTENSION",
      type: "READY",
      version: chrome.runtime.getManifest().version
    }, SITE_ORIGIN);
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== SITE_ORIGIN) return;
    const data = event.data || {};
    if (data.source !== "ZTSA_WEBSITE" || data.type !== "OPEN_AUDITOR") return;
    chrome.runtime.sendMessage({type:"OPEN_DASHBOARD"}, () => {
      window.postMessage({
        source:"ZTSA_EXTENSION",
        type:"OPEN_RESULT",
        ok:!chrome.runtime.lastError
      }, SITE_ORIGIN);
    });
  });
  announceReady();
  window.addEventListener("DOMContentLoaded", announceReady, {once:true});
})();