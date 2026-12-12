// Popup: control Activo / No activo de la pestaña
document.addEventListener('DOMContentLoaded', () => {
  const statusBanner = document.getElementById('status-banner');
  const statusText = document.getElementById('status-text');
  const btnSetActive = document.getElementById('btn-set-active');
  const btnSetInactive = document.getElementById('btn-set-inactive');
  const hintText = document.getElementById('hint-text');
  const versionSpan = document.querySelector('.version');
  if (versionSpan && chrome?.runtime?.getManifest) {
    try {
      versionSpan.innerText = 'v' + chrome.runtime.getManifest().version;
    } catch (e) {}
  }

  // Clave personal de OCR.Space: solo en chrome.storage.local; nunca se escribe en el código ni en Git.
  const keyInput = document.getElementById('ocr-key');
  const keySave = document.getElementById('ocr-key-save');
  const keyHint = document.getElementById('ocr-key-hint');
  if (keyInput && keySave && chrome?.storage?.local) {
    chrome.storage.local.get('lcOcrSpaceKey', data => { if (data?.lcOcrSpaceKey) keyInput.placeholder = 'Clave guardada (escribe para cambiarla)'; });
    keySave.addEventListener('click', () => {
      const value = keyInput.value.trim();
      if (value && !/^[A-Za-z0-9]{8,40}$/.test(value)) { keyHint.textContent = 'La clave debe tener de 8 a 40 letras o números.'; return; }
      const done = () => { keyInput.value = ''; keyHint.textContent = value ? 'Clave guardada. Las fotos escaneadas se envían a OCR.Space.' : 'Clave borrada. El escaneo es local.'; };
      if (value) chrome.storage.local.set({ lcOcrSpaceKey: value }, done); else chrome.storage.local.remove('lcOcrSpaceKey', done);
    });
  }

  let currentTabId = null;
  let isTabActive = true;

  function updateUI(active) {
    isTabActive = active;
    if (active) {
      statusBanner.className = 'status-banner active';
      statusText.innerText = 'ACTIVO';
      btnSetActive.classList.add('selected');
      btnSetInactive.classList.remove('selected');
      hintText.innerText = 'Módulo activo en esta pestaña.';
    } else {
      statusBanner.className = 'status-banner inactive';
      statusText.innerText = 'NO ACTIVO';
      btnSetInactive.classList.add('selected');
      btnSetActive.classList.remove('selected');
      hintText.innerText = 'Módulo desactivado en esta pestaña.';
    }
  }

  function showProfileRequired() {
    updateUI(false);
    statusText.textContent = 'PERFIL PENDIENTE';
    hintText.textContent = 'Completa tu nombre y código de asesor en Laraigo.';
    btnSetActive.disabled = true;
    btnSetInactive.disabled = true;
    statusBanner.style.cursor = 'default';
  }

  function applyStateToTab(active) {
    if (btnSetActive.disabled) return;
    updateUI(active);
    if (!currentTabId) return;

    chrome.tabs.sendMessage(currentTabId, { type: 'SET_TAB_STATUS', active }, (res) => {
      if (res?.profileRequired) showProfileRequired();
      if (chrome.runtime.lastError || !res) {
        // Fallback por si la pestaña no se había recargado aún
        if (chrome.scripting) {
          chrome.scripting.executeScript({
            target: { tabId: currentTabId },
            func: (shouldBeActive) => {
              sessionStorage.setItem('lucario_tab_disabled', shouldBeActive ? 'false' : 'true');
              const mainWidget = document.getElementById('lucario-container');
              const miniPill = document.getElementById('lucario-disabled-pill');
              if (mainWidget) mainWidget.style.display = shouldBeActive ? 'block' : 'none';
              if (miniPill) miniPill.style.display = shouldBeActive ? 'none' : 'flex';
            },
            args: [active]
          }).catch(() => {});
        }
      }
    });
  }

  // Consultar el estado actual de la pestaña activa
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs && tabs[0];
    if (!activeTab || !activeTab.id) {
      hintText.innerText = 'Abre primero la pestaña de la plataforma.';
      return;
    }

    currentTabId = activeTab.id;

    chrome.tabs.sendMessage(currentTabId, { type: 'GET_TAB_STATUS' }, (res) => {
      if (res?.profileRequired) {
        showProfileRequired();
      } else if (!chrome.runtime.lastError && res && typeof res.active === 'boolean') {
        updateUI(res.active);
      } else if (chrome.scripting) {
        chrome.scripting.executeScript({
          target: { tabId: currentTabId },
          func: () => sessionStorage.getItem('lucario_tab_disabled') !== 'true'
        }).then((results) => {
          if (results && results[0]) {
            updateUI(Boolean(results[0].result));
          }
        }).catch(() => {});
      }
    });
  });

  btnSetActive.addEventListener('click', () => {
    applyStateToTab(true);
  });

  btnSetInactive.addEventListener('click', () => {
    applyStateToTab(false);
  });

  statusBanner.style.cursor = 'pointer';
  statusBanner.addEventListener('click', () => {
    applyStateToTab(!isTabActive);
  });
});
