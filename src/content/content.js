// ============================================================================
// LUCARIO - EXP - CONTENT SCRIPT (ISOLATED WORLD)
// ============================================================================
// Script principal de contenido para optimización de tiempos y soporte en la plataforma de tickets.
//
// ESTRUCTURA MODULAR DEL ARCHIVO:
//   BLOQUE 1: CONSTANTES GENERALES Y DICCIONARIO DE SUBMOTIVOS
//   BLOQUE 2: ESTADO INDEPENDIENTE POR PESTAÑA
//   BLOQUE 3: FILTRO ANTI-DUPLICADOS SINCRONIZADO ENTRE PESTAÑAS
//   BLOQUE 4: PUENTE DE RED CON LA API DE LA PLATAFORMA (page-bridge.js)
//   BLOQUE 5: DELIMITADOR GEOMÉTRICO Y SELECTORES DEL DOM DE LA PLATAFORMA
//   BLOQUE 6: ANÁLISIS DE IMÁGENES EN CANVAS (TOA VS EQUIPO/CINTILLO)
//   BLOQUE 7: REGLAS DE DECISIÓN DEL 2° MENSAJE SEGÚN SUBMOTIVO
//   BLOQUE 8: MANIPULACIÓN DEL INPUT Y ENVÍO DE MENSAJES (DOM & API)
//   BLOQUE 9: EXTRACCIÓN DE METADATOS ("Submotivo:", SOT, TICKET)
//   BLOQUE 10: FLUJO DE ATENCIÓN EN 2° PLANO POR API (SALUDO 0s + 5s)
//   BLOQUE 11: ESCÁNER AUTOMÁTICO DE COLA Y OBSERVADORES DE BANDEJA
//   BLOQUE 12: INTERFAZ GRÁFICA DE USUARIO (PANEL LUCARIO Y MINI-CUBO)
// ============================================================================

(async function () {
  'use strict';

  if (window.__lucarioProfileBoot === '2.6.16') return;
  window.__lucarioProfileBoot = '2.6.16';
  const PROFILE_KEY = 'lucario_advisor_profile_v1';

  function parseAdvisorProfile(value) {
    const name = String(value?.name || '').trim();
    const code = String(value?.code || '').trim().toUpperCase();
    return name.length > 0 && name.length <= 60 && /^[A-Z0-9]{1,24}$/.test(code)
      ? { name, code } : null;
  }

  function readAdvisorProfile() {
    try { return parseAdvisorProfile(JSON.parse(localStorage.getItem(PROFILE_KEY))); }
    catch { return null; }
  }

  function requestAdvisorProfile() {
    return new Promise((resolve) => {
      const form = document.createElement('form');
      form.id = 'lc-advisor-setup';
      form.setAttribute('aria-labelledby', 'lc-advisor-setup-title');
      form.innerHTML = `
        <h2 id="lc-advisor-setup-title">Configura tu perfil de asesor</h2>
        <p>Ingresa tu nombre y cuenta E para activar LUCARIO EXP.</p>
        <label for="lc-profile-name">Nombre completo</label>
        <input id="lc-profile-name" name="advisorName" required maxlength="60" autocomplete="name">
        <label for="lc-profile-code">Cuenta E</label>
        <input id="lc-profile-code" name="advisorCode" required maxlength="24" pattern="[Ee][A-Za-z0-9]{1,23}"
               title="Empieza con E y usa solo letras y números" autocapitalize="characters" autocomplete="off" spellcheck="false">
        <button type="submit">Guardar y continuar</button>
        <p role="alert" id="lc-profile-error"></p>
      `;
      const statusWhileLocked = (message, sender, respond) => {
        if (message?.type === 'GET_TAB_STATUS' || message?.type === 'SET_TAB_STATUS') {
          respond({ active: false, profileRequired: true });
        }
      };
      chrome.runtime.onMessage.addListener(statusWhileLocked);
      const finish = (profile) => {
        chrome.runtime.onMessage.removeListener?.(statusWhileLocked);
        window.removeEventListener('storage', onProfileSaved);
        form.remove();
        resolve(profile);
      };
      const onProfileSaved = (event) => {
        if (event.key !== PROFILE_KEY) return;
        const profile = readAdvisorProfile();
        if (profile) finish(profile);
      };
      window.addEventListener('storage', onProfileSaved);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const profile = parseAdvisorProfile({
          name: form.elements.advisorName.value,
          code: form.elements.advisorCode.value
        });
        const error = form.querySelector('[role="alert"]');
        if (!profile || !/^E[A-Z0-9]{1,23}$/.test(profile.code)) {
          error.textContent = 'Ingresa tu nombre y una cuenta E válida.';
          return;
        }
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); }
        catch {
          error.textContent = 'No se pudo guardar el perfil. Vuelve a intentarlo.';
          return;
        }
        finish(profile);
      });
      document.body.appendChild(form);
    });
  }

  let advisorProfile = readAdvisorProfile() || await requestAdvisorProfile();

  // ==========================================================================
  // BLOQUE 1: CONSTANTES GENERALES Y DICCIONARIO DE SUBMOTIVOS
  // ==========================================================================

  const INITIAL_CONTACT_TEXT = "Hola Técnico, Procederemos con la atención";
  const FOLLOW_UP_INTERVAL_MS = 5000; // 5 segundos de espera antes del 2° mensaje

  const SERVICE_REASON_RULES = [
    {
      id: "reenvio",
      name: "Reenvío de señal",
      keywords: ["reenvio"],
      defaultQuestion: "Enviar captura de reenvio desde su toa"
    },
    {
      id: "cintillos",
      name: "Consulta de Cintillos",
      keywords: ["cintillo", "fat", "tap"],
      defaultQuestion: "Enviar captura de imagen de Fat/Tap y cintillos"
    },
    {
      id: "mesh",
      name: "Registro de Mesh",
      keywords: ["mesh", "repetidor", "medh"],
      defaultQuestion: "Enviar imagen del repetidor"
    },
    {
      id: "manto",
      name: "SOT de Manto",
      keywords: ["manto", "mantto", "mantenimiento"],
      defaultQuestion: "Enviar motivo de sot de manto"
    },
    {
      id: "pext",
      name: "Derivación a PEXT",
      keywords: ["pext", "derivacion", "planta externa"],
      defaultQuestion: "Enviar evidencias porfavor"
    },
    {
      id: "activaciones",
      name: "Activaciones",
      keywords: ["activacion", "activar"],
      defaultQuestion: "Enviar error de toa"
    }
  ];

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ==========================================================================
  // BLOQUE 2: ESTADO INDEPENDIENTE POR PESTAÑA
  // ==========================================================================
  let isDisabledInThisTab = sessionStorage.getItem('lucario_tab_disabled') === 'true';
  let isMinimizedToCube = localStorage.getItem('lucario_minimized') === 'true';
  let cubeTransitioning = false;
  let manualObserver = null;
  let inboxArrivalObserver = null;

  // ==========================================================================
  // BLOQUE 3: FILTRO ANTI-DUPLICADOS SINCRONIZADO ENTRE PESTAÑAS
  // ==========================================================================
  let answeredRegistry = {};
  let skippedTickets = new Set();
  let isSendingLock = false;
  let isStepInProgress = false;

  chrome.storage.local.get(["lucario_answered_registry"], (res) => {
    if (res.lucario_answered_registry) {
      const now = Date.now();
      const cleaned = {};
      for (const [key, ts] of Object.entries(res.lucario_answered_registry)) {
        // Descartar claves antiguas GREETED_* que fueron marcadas falsamente por lastreplyuser del Bot
        if (key.startsWith('GREETED_')) continue;
        if (now - ts < 24 * 60 * 60 * 1000) {
          cleaned[key] = ts;
        }
      }
      answeredRegistry = cleaned;
      chrome.storage.local.set({ lucario_answered_registry: answeredRegistry });
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.lucario_answered_registry?.newValue) {
        answeredRegistry = changes.lucario_answered_registry.newValue;
      }
    }
  });

  function markTicketAsGreeted(sot, ticketNum, convId) {
    const now = Date.now();
    if (sot) {
      const cleanSot = String(sot).trim();
      if (cleanSot) answeredRegistry[`V2_GREETED_SOT_${cleanSot}`] = answeredRegistry[`V2_GREETED_SOT_${cleanSot}`] || now;
    }
    if (ticketNum) {
      const cleanTkt = String(ticketNum).trim();
      if (cleanTkt) {
        apiGreetedTickets.add(cleanTkt);
        answeredRegistry[`V2_GREETED_TKT_${cleanTkt}`] = answeredRegistry[`V2_GREETED_TKT_${cleanTkt}`] || now;
      }
    }
    if (convId) {
      const cleanConv = String(convId).trim();
      if (cleanConv && cleanConv !== '0') {
        apiGreetedConvs.add(cleanConv);
        answeredRegistry[`V2_GREETED_CONV_${cleanConv}`] = answeredRegistry[`V2_GREETED_CONV_${cleanConv}`] || now;
      }
    }
    chrome.storage.local.set({ lucario_answered_registry: answeredRegistry });
  }

  function wasTicketAlreadyGreeted(sot, ticketNum, convId) {
    if (ticketNum) {
      const cleanTkt = String(ticketNum).trim();
      if (apiGreetedTickets.has(cleanTkt) || apiAnsweredTickets.has(cleanTkt)) return true;
      if (answeredRegistry[`V2_GREETED_TKT_${cleanTkt}`] || answeredRegistry[`TICKET_${cleanTkt}`]) return true;
    }
    if (convId) {
      const cleanConv = String(convId).trim();
      if (cleanConv && cleanConv !== '0') {
        if (apiGreetedConvs.has(cleanConv) || apiAnsweredConvs.has(cleanConv)) return true;
        if (answeredRegistry[`V2_GREETED_CONV_${cleanConv}`] || answeredRegistry[`CONV_${cleanConv}`]) return true;
      }
    }
    if (!ticketNum && !convId && sot) {
      const cleanSot = String(sot).trim();
      if (answeredRegistry[`V2_GREETED_SOT_${cleanSot}`] || answeredRegistry[`SOT_${cleanSot}`]) return true;
    }
    return false;
  }

  function markTicketAsAnswered(sot, ticketNum, signature, convId = null) {
    const now = Date.now();
    if (sot) answeredRegistry[`SOT_${sot}`] = now;
    if (ticketNum) {
      const cleanTkt = String(ticketNum).trim();
      if (cleanTkt) {
        apiAnsweredTickets.add(cleanTkt);
        answeredRegistry[`TICKET_${cleanTkt}`] = now;
      }
    }
    if (signature) answeredRegistry[`SIG_${signature}`] = now;
    if (convId) {
      const cleanConv = String(convId).trim();
      if (cleanConv && cleanConv !== '0') {
        apiAnsweredConvs.add(cleanConv);
        answeredRegistry[`CONV_${cleanConv}`] = now;
      }
    }
    markTicketAsGreeted(sot, ticketNum, convId);
    chrome.storage.local.set({ lucario_answered_registry: answeredRegistry });
  }

  function wasTicketAlreadyAnsweredInStorage(sot, ticketNum, signature, convId = null) {
    // Si conocemos el número de Ticket o conversationid, comprobamos ambos en memoria RAM y storage
    if (ticketNum) {
      const cleanTkt = String(ticketNum).trim();
      if (apiAnsweredTickets.has(cleanTkt) || answeredRegistry[`TICKET_${cleanTkt}`]) {
        return { answered: true, reason: `El Ticket ${cleanTkt} ya fue respondido.` };
      }
    }
    if (convId) {
      const cleanConv = String(convId).trim();
      if (cleanConv && cleanConv !== '0' && (apiAnsweredConvs.has(cleanConv) || answeredRegistry[`CONV_${cleanConv}`])) {
        return { answered: true, reason: `La conversación ${cleanConv} ya fue respondida.` };
      }
    }
    if (ticketNum || convId) {
      return { answered: false };
    }
    if (sot && answeredRegistry[`SOT_${sot}`]) {
      return { answered: true, reason: `La SOT ${sot} ya fue respondida.` };
    }
    if (signature && answeredRegistry[`SIG_${signature}`]) {
      return { answered: true, reason: `Este ticket ya fue respondido.` };
    }
    return { answered: false };
  }

  let isScanningQueue = !isDisabledInThisTab;
  let isGreetingPaused = false;
  chrome.storage.local.get(['lucario_greeting_paused'], res => {
    isGreetingPaused = Boolean(res?.lucario_greeting_paused);
    updateGreetingPauseUI();
  });
  let isPausedForQuestion = false;
  let scannerLoopTimeout = null;
  let currentTicketIndex = 0;

  const imageClassificationCache = new Map();

  // ==========================================================================
  // BLOQUE 4: PUENTE DE RED CON LA API DE LA PLATAFORMA (page-bridge.js)
  // Permite leer Submotivo/SOT directo del JSON (UFN_CONVERSATION_PERSON_SEL / INTERACTION)
  // sin depender del scroll, y enviar mensajes directo a POST /api/ticket/reply
  // ==========================================================================
  // Handshake criptográfico de sesión con page-bridge.js
  const _SEC_STORAGE_KEY = '__lucario_exp_sec_n_' + (function () {
    let h = 0, s = window.location.host || 'lucario';
    for (let i = 0; i < s.length; i++) { h = ((h << 5) - h) + s.charCodeAt(i); h |= 0; }
    return Math.abs(h).toString(36);
  })();

  let localFallbackNonce = '';
  function getBridgeNonce() {
    try {
      let n = sessionStorage.getItem(_SEC_STORAGE_KEY);
      if (!n) {
        n = 'n_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem(_SEC_STORAGE_KEY, n);
      }
      localFallbackNonce = n;
      return n;
    } catch (e) {
      if (!localFallbackNonce) {
        localFallbackNonce = 'n_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      }
      return localFallbackNonce;
    }
  }

  const apiTicketsByTicketNum = new Map();
  const apiTicketsByConvId = new Map();
  const apiInteractionsByConvId = new Map();
  const apiPersonByTicketNum = new Map();
  const apiPersonByConvId = new Map();
  const apiGreetedTickets = new Set();
  const apiGreetedConvs = new Set();
  const apiAnsweredTickets = new Set();
  const apiAnsweredConvs = new Set();
  const greetedTimestampByTicket = new Map();
  const backgroundTicketsInProgress = new Set();
  const backgroundConvsInProgress = new Set();
  const notifiedTicketsLocalSet = new Set();
  const pendingBridgeRequests = new Map();
  let lastOpenedTicketNum = null;
  let lastOpenedConvId = null;
  let reduxSelectedTicketNum = null;
  let reduxSelectedConvId = null;

  // Enviar notificación nativa de Windows (Punto 1) con filtro de 1 sola vez por Ticket (Punto 5)
  function notifyNewTicketOnce(ticketNum, techName = '') {
    if (isDisabledInThisTab) return;
    const cleanNum = String(ticketNum || '').trim();
    if (!cleanNum) return;

    const ticketKey = `TKT_${cleanNum}`;
    if (notifiedTicketsLocalSet.has(ticketKey)) return;
    if (wasTicketAlreadyAnsweredInStorage(null, cleanNum, null).answered) return;

    notifiedTicketsLocalSet.add(ticketKey);

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        chrome.runtime.sendMessage({
          action: "notifyNewTicket",
          ticketKey,
          ticketNum: cleanNum,
          techName: String(techName || '').trim()
        });
      } catch (e) {}
    }
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'LUCARIO_BRIDGE') return;

    // Validación y sincronización de Handshake Criptográfico con page-bridge.js
    if (event.data._nonce && typeof event.data._nonce === 'string') {
      try {
        const currentNonce = sessionStorage.getItem(_SEC_STORAGE_KEY);
        if (!currentNonce) {
          sessionStorage.setItem(_SEC_STORAGE_KEY, event.data._nonce);
        } else if (event.data._nonce !== currentNonce) {
          sessionStorage.setItem(_SEC_STORAGE_KEY, event.data._nonce);
        }
        localFallbackNonce = event.data._nonce;
      } catch (e) {}
    }

    const msg = event.data;

    // LUCARIO - EXP: mensajes en vivo (cliente/asesor) para reaccionar al instante
    if (msg.type === 'LIVE_MESSAGE') {
      try { tplKickSoon(); } catch (e) { }
      try { shyOnLiveMessage(msg); } catch (e) { }
      return;
    }

    // 0. Sincronización en tiempo real del ticket seleccionado en Redux (state.inbox.ticketSelected)
    if (msg.type === 'TICKET_SELECTED') {
      reduxSelectedTicketNum = msg.ticketnum ? String(msg.ticketnum).trim() : null;
      reduxSelectedConvId = msg.conversationid ? Number(msg.conversationid) : null;
      if (reduxSelectedTicketNum) lastOpenedTicketNum = reduxSelectedTicketNum;
      if (reduxSelectedConvId) lastOpenedConvId = reduxSelectedConvId;
      tplCache = { ticket: null, at: 0, key: null };
      try { tplKickSoon(); setTimeout(tplKickSoon, 250); setTimeout(tplKickSoon, 800); } catch (e) { }
      if (msg.ticket && msg.ticket.ticketnum && msg.ticket.conversationid) {
        const tNum = String(msg.ticket.ticketnum).trim();
        const cId = Number(msg.ticket.conversationid);
        apiTicketsByTicketNum.set(tNum, msg.ticket);
        apiTicketsByConvId.set(cId, msg.ticket);
      }
      return;
    }

    // 1. Respuesta a comandos enviados desde content.js (SEND_API_REPLY / FETCH_CONVERSATION_INTERACTIONS / POLL_ASSIGNED)
    if (
      (msg.type === 'API_REPLY_RESULT' ||
        msg.type === 'FETCH_INTERACTIONS_RESULT' ||
        msg.type === 'CLOSE_TICKET_RESULT' ||
        msg.type === 'POLL_ASSIGNED_RESULT') &&
      msg.requestId
    ) {
      const resolver = pendingBridgeRequests.get(msg.requestId);
      if (resolver) {
        pendingBridgeRequests.delete(msg.requestId);
        if (msg.type === 'API_REPLY_RESULT' && msg.ok && msg.ticketnum) {
          clearWaitingTimerOnTicketDom(msg.ticketnum);
        }
        resolver(msg);
      }
      return;
    }

    // 2. Lista de tickets en bandeja "Asignados" (UFN_CONVERSATION_SEL_TICKETSBYUSER)
    if (msg.type === 'ASSIGNED_TICKETS' && Array.isArray(msg.tickets)) {
      for (const t of msg.tickets) {
        if (!t || !t.ticketnum) continue;
        const tNum = String(t.ticketnum).trim();
        const cId = Number(t.conversationid);
        const statusUpper = String(t.status || '').toUpperCase();
        if (statusUpper && statusUpper !== 'ASIGNADO') continue;

        apiTicketsByTicketNum.set(tNum, t);
        if (cId) apiTicketsByConvId.set(cId, t);

        // Notificación nativa de Windows (1 sola vez por Ticket) apenas aparece en ASIGNADO (sin entrar al ticket)
        if (!isDisabledInThisTab) {
          notifyNewTicketOnce(tNum, t.displayname || '');
        }

        // Atención automática 100% en 2° plano por API (sin entrar al ticket ni scrollear)
        if (!isDisabledInThisTab && isScanningQueue && !isPausedForQuestion) {
          const alreadyDone = wasTicketAlreadyAnsweredInStorage(null, tNum, null, cId).answered;

          if (!alreadyDone && !backgroundTicketsInProgress.has(tNum) && (!cId || !backgroundConvsInProgress.has(cId))) {
            processTicketInBackgroundViaApi(t);
          }
        }
      }
    }

    // 3. Historial de mensajes de la conversación (UFN_CONVERSATION_SEL_INTERACTION)
    if (msg.type === 'INTERACTIONS' && msg.conversationid && Array.isArray(msg.interactions)) {
      const cId = Number(msg.conversationid);
      apiInteractionsByConvId.set(cId, msg.interactions);
      try { tplKickSoon(); } catch (e) { }
      const matchedTkt = apiTicketsByConvId.get(cId);
      // Solo actualizar lastOpenedConvId / lastOpenedTicketNum si fue clic del usuario en la UI (no desde llamadas en 2° plano)
      if (!msg.isFromBackground) {
        lastOpenedConvId = cId;
        if (matchedTkt && matchedTkt.ticketnum) {
          lastOpenedTicketNum = String(matchedTkt.ticketnum).trim();
        }
      }
      if (doesInteractionsListHaveGreeting(msg.interactions)) {
        markTicketAsGreeted(null, matchedTkt?.ticketnum || null, cId);
      }
    }

    // 4. Datos completos de la persona y variablecontext (incluye useranswer con SOT y Submotivo)
    if (msg.type === 'PERSON_CONTEXT' && msg.person) {
      const p = msg.person;
      const vc = typeof p.variablecontext === 'string'
        ? (() => { try { return JSON.parse(p.variablecontext); } catch (e) { return {}; } })()
        : (p.variablecontext || {});
      const tNum = String(msg.ticketnum || p.ticketnum || vc?.ticketnum || '').trim();
      const cId = Number(msg.conversationid || vc?.conversationid || 0);
      if (tNum) {
        apiPersonByTicketNum.set(tNum, p);
        try { tplKickSoon(); } catch (e) { }
        if (!msg.isFromBackground) {
          lastOpenedTicketNum = tNum;
        }
      }
      if (cId) {
        apiPersonByConvId.set(cId, p);
        if (!msg.isFromBackground) {
          lastOpenedConvId = cId;
        }
      }
      if (tNum && cId && !apiTicketsByTicketNum.has(tNum)) {
        const synthesized = {
          conversationid: cId,
          ticketnum: tNum,
          personid: Number(p.personid || vc?.personid),
          communicationchannelid: Number(p.lastcommunicationchannelid || vc?.communicationchannelid || 64),
          personcommunicationchannel: String(vc?.personcommunicationchannel || ''),
          communicationchannelsite: String(vc?.communicationchannelsite || '51915021111'),
          communicationchanneltype: 'WHAL',
          postexternalid: null,
          status: 'ASIGNADO'
        };
        apiTicketsByTicketNum.set(tNum, synthesized);
        apiTicketsByConvId.set(cId, synthesized);
      }
    }
  });

  function getActiveTicketMeta(explicitTicketNum = null) {
    const tNum = explicitTicketNum || getCurrentTicketNumber();
    if (tNum && apiTicketsByTicketNum.has(tNum)) {
      return apiTicketsByTicketNum.get(tNum);
    }
    if (tNum && apiPersonByTicketNum.has(tNum)) {
      const p = apiPersonByTicketNum.get(tNum);
      const vc = typeof p.variablecontext === 'string'
        ? (() => { try { return JSON.parse(p.variablecontext); } catch (e) { return {}; } })()
        : (p.variablecontext || {});
      if (vc.conversationid && (p.personid || vc.personid)) {
        return {
          conversationid: Number(vc.conversationid),
          ticketnum: tNum,
          personid: Number(p.personid || vc.personid),
          communicationchannelid: Number(p.lastcommunicationchannelid || vc.communicationchannelid || 64),
          personcommunicationchannel: String(vc.personcommunicationchannel || ''),
          communicationchannelsite: String(vc.communicationchannelsite || '51915021111'),
          communicationchanneltype: 'WHAL',
          postexternalid: null
        };
      }
    }
    if (reduxSelectedConvId && apiTicketsByConvId.has(Number(reduxSelectedConvId))) {
      return apiTicketsByConvId.get(Number(reduxSelectedConvId));
    }
    if (apiTicketsByTicketNum.size === 1) {
      return Array.from(apiTicketsByTicketNum.values())[0];
    }
    return null;
  }

  function getInteractionRawText(item) {
    if (!item || typeof item !== 'object') return '';
    return String(
      item.interactiontext ||
      item.text ||
      item.messagetext ||
      item.lastmessage ||
      ''
    );
  }

  function isHumanAdvisorInteraction(item) {
    if (!item || typeof item !== 'object') return false;
    const iType = String(item.interactiontype || item.typemessage || '').toUpperCase();
    if (iType === 'LOG') return false;
    const uType = String(item.usertype || '').toUpperCase();
    if (uType === 'BOT' || uType === 'CLIENT' || uType === 'PERSON' || uType === 'CLIENTE') return false;
    const uid = Number(item.userid || 0);
    // En la plataforma userid 2 y 3 corresponden al bot de flujo automático
    if (uid === 2 || uid === 3) return false;
    // Un identificador positivo no demuestra que el remitente sea asesor.
    // Evita detectar preguntas de 3 minutos o plantillas enviadas por clientes.
    return uType === 'ASESOR' || uType === 'AGENT';
  }

  function getCurrentTicketInteractionsSlice(interactions) {
    if (!Array.isArray(interactions) || interactions.length === 0) return [];
    let lastSubmotivoIdx = -1;
    for (let i = interactions.length - 1; i >= 0; i--) {
      const item = interactions[i];
      if (!item || String(item.interactiontype || '').toUpperCase() === 'LOG') continue;
      const txt = getInteractionRawText(item);
      if (/submotivo\s*:/i.test(txt)) {
        lastSubmotivoIdx = i;
        break;
      }
    }
    if (lastSubmotivoIdx >= 0) {
      return interactions.slice(lastSubmotivoIdx);
    }
    // Si la plantilla Submotivo vino en person.variablecontext, cortar desde el último LOG de asignación/apertura
    for (let i = interactions.length - 1; i >= 0; i--) {
      const item = interactions[i];
      if (!item) continue;
      const iType = String(item.interactiontype || item.typemessage || '').toUpperCase();
      const txt = getInteractionRawText(item).toUpperCase();
      if (iType === 'LOG' && (txt.includes('ASIGNADO A HOLDING') || txt.includes('NUEVO TICKET') || txt.includes('INICIO DE CONVERSACION'))) {
        return interactions.slice(i);
      }
    }
    return interactions.slice(-6);
  }

  function extractTextFromPersonContext(person, targetTicketNum = null, targetConvId = null) {
    if (!person || typeof person !== 'object') return '';
    let out = '';
    const vc = typeof person.variablecontext === 'string'
      ? (() => { try { return JSON.parse(person.variablecontext); } catch (e) { return {}; } })()
      : (person.variablecontext || {});
    const vcTkt = String(person.ticketnum || vc?.ticketnum || '').trim();
    const vcConv = String(vc?.conversationid || '').trim();
    const matchesTarget =
      (!targetTicketNum && !targetConvId) ||
      (!vcTkt && !vcConv) ||
      (targetTicketNum && vcTkt === String(targetTicketNum).trim()) ||
      (targetConvId && vcConv === String(targetConvId).trim());
    if (!matchesTarget) return '';

    if (vc?.useranswer) {
      out += '\n' + String(vc.useranswer);
    }
    if (vc && typeof vc === 'object') {
      for (const [k, val] of Object.entries(vc)) {
        if (k === 'useranswer' || val == null) continue;
        const strVal = String(val).trim();
        if (!strVal) continue;
        if (/submotivo\s*:/i.test(strVal) || /sot\s*[:#-]/i.test(strVal)) {
          out += '\n' + strVal;
        } else if (/^submotivo$/i.test(k.trim())) {
          out += `\nSubmotivo: ${strVal}`;
        } else if (/^sot$/i.test(k.trim()) || /numero.*sot/i.test(k.trim())) {
          out += `\nSOT: ${strVal}`;
        }
      }
    }
    return out;
  }

  function getApiCollectedTextForTicket(explicitTicketNum = null) {
    const tNum = explicitTicketNum || getCurrentTicketNumber();
    const meta = getActiveTicketMeta(tNum);
    const convId = meta?.conversationid || (reduxSelectedConvId && !explicitTicketNum ? reduxSelectedConvId : 0);
    const person =
      (tNum ? apiPersonByTicketNum.get(tNum) : null) ||
      (convId ? apiPersonByConvId.get(Number(convId)) : null) ||
      null;
    let combined = '';

    // 1. Extraer plantilla completa con SOT y Submotivo desde variablecontext (useranswer y variables de sesión)
    if (person) {
      combined += extractTextFromPersonContext(person, tNum, convId);
    }

    // 2. Respaldo desde lastmessage del ticket en Asignados si contiene la plantilla
    if (meta && meta.lastmessage && /submotivo\s*:/i.test(String(meta.lastmessage))) {
      combined += '\n' + String(meta.lastmessage);
    }

    // 3. Interacciones del ticket actual desde UFN_CONVERSATION_SEL_INTERACTION
    // Incluir mensajes del técnico y también la plantilla inicial aunque tenga usertype === 'BOT'
    if (convId && apiInteractionsByConvId.has(Number(convId))) {
      const rawInteractions = apiInteractionsByConvId.get(Number(convId)) || [];
      const currentSlice = getCurrentTicketInteractionsSlice(rawInteractions);
      for (const item of currentSlice) {
        if (!item) continue;
        const iType = String(item.interactiontype || item.typemessage || '').toLowerCase();
        if (iType === 'log') continue;
        const iTxt = getInteractionRawText(item);
        if (!iTxt) continue;
        const isBotUser = String(item.usertype || '').toUpperCase() === 'BOT' || Number(item.userid) === 2;
        if (iType === 'text' && (!isBotUser || /submotivo\s*:/i.test(iTxt) || /sot\s*[:#-]/i.test(iTxt))) {
          combined += '\n' + iTxt;
        }
      }
    }

    return combined;
  }

  // Limpia inmediatamente en el DOM el badge rojo de mensajes no leídos y el temporizador rojo "Tiempo de espera de la persona"
  function clearWaitingTimerOnTicketDom(tNum) {
    try {
      if (!tNum) return;
      const cleanNum = String(tNum).trim();
      const allDivs = document.querySelectorAll('div, span');
      for (const el of allDivs) {
        if (el.textContent && el.textContent.trim() === cleanNum) {
          const card =
            el.closest('[class*="containerItemTicket"]') ||
            el.closest('[class*="itemSelected"]') ||
            el.closest('div[style*="cursor"]') ||
            el.parentElement?.parentElement?.parentElement;
          if (card) {
            // 1. Ocultar badge numérico rojo de nuevos mensajes (+9, 1, etc.)
            const badges = card.querySelectorAll('[class*="yo"], [class*="badge"], [style*="#b41a1a"]');
            badges.forEach((b) => { b.style.display = 'none'; });

            // 2. Ocultar chip rojo "Tiempo de espera de la persona" (#FB5F5F)
            const redTimers = card.querySelectorAll('[style*="#FB5F5F"], [style*="rgb(251, 95, 95)"]');
            redTimers.forEach((rt) => { rt.style.display = 'none'; });
            break;
          }
        }
      }
    } catch (e) {}
  }

  function sendMessageViaApi(messageText, explicitTicketMeta = null, isFirstReply = null, forceManual = false) {
    const ticketMeta = explicitTicketMeta || getActiveTicketMeta();
    if (!ticketMeta || !ticketMeta.conversationid || !ticketMeta.personid) {
      return Promise.resolve(false);
    }

    // Inferir isFirstReply si viene null: true si no estaba respondido o tiene mensajes pendientes
    const shouldMarkAnswered = isFirstReply !== null
      ? Boolean(isFirstReply)
      : Boolean(!ticketMeta.isAnswered || (ticketMeta.countnewmessages || 0) > 0 || !ticketMeta.lastreplyuser);

    const reqId = 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    return new Promise((resolve) => {
      // Mayor que el timeout del puente (15 s) para recibir su respuesta antes que esta.
      const timer = setTimeout(() => {
        pendingBridgeRequests.delete(reqId);
        resolve(null); // Estado desconocido: la API podria haber enviado pese al timeout.
      }, 17000);

      pendingBridgeRequests.set(reqId, (res) => {
        clearTimeout(timer);
        // Resultado incierto (timeout del servidor): no reintentar por DOM ni reenviar.
        if (res && res.uncertain) return resolve(null);
        const ok = Boolean(res && res.ok);
        if (ok && ticketMeta.ticketnum) {
          clearWaitingTimerOnTicketDom(ticketMeta.ticketnum);
        }
        resolve(ok);
      });

      window.postMessage({
        source: 'LUCARIO_CONTENT',
        action: 'SEND_API_REPLY',
        requestId: reqId,
        _nonce: getBridgeNonce(),
        payload: {
          ticketMeta,
          messageText,
          isFirstReply: shouldMarkAnswered,
          forceManual: Boolean(forceManual)
        }
      }, '*');
    });
  }

  function fetchConversationDetailsViaBridge(conversationid, personid, ticketnum = null, timeoutMs = 6500) {
    if (!conversationid) return Promise.resolve({ ok: false, interactions: [], person: null });

    const reqId = 'fetch_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingBridgeRequests.delete(reqId);
        resolve({
          ok: false,
          interactions: apiInteractionsByConvId.get(Number(conversationid)) || [],
          person:
            (ticketnum ? apiPersonByTicketNum.get(String(ticketnum).trim()) : null) ||
            apiPersonByConvId.get(Number(conversationid)) ||
            null
        });
      }, timeoutMs);

      pendingBridgeRequests.set(reqId, (res) => {
        clearTimeout(timer);
        if (res && Array.isArray(res.interactions) && res.interactions.length > 0) {
          apiInteractionsByConvId.set(Number(conversationid), res.interactions);
        }
        if (res && res.person) {
          const pTkt = String(res.person.ticketnum || res.person.variablecontext?.ticketnum || ticketnum || '').trim();
          if (pTkt) apiPersonByTicketNum.set(pTkt, res.person);
        }
        resolve({
          ok: Boolean(res && res.ok),
          interactions: res?.interactions || apiInteractionsByConvId.get(Number(conversationid)) || [],
          person: res?.person || (ticketnum ? (apiPersonByTicketNum.get(String(ticketnum).trim()) || null) : null)
        });
      });

      window.postMessage({
        source: 'LUCARIO_CONTENT',
        action: 'FETCH_CONVERSATION_INTERACTIONS',
        requestId: reqId,
        _nonce: getBridgeNonce(),
        payload: { conversationid, personid, ticketnum }
      }, '*');
    });
  }

  function pollAssignedTicketsViaBridge() {
    const reqId = 'poll_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingBridgeRequests.delete(reqId);
        resolve(false);
      }, 3500);

      pendingBridgeRequests.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(Boolean(res && res.ok));
      });

      window.postMessage({
        source: 'LUCARIO_CONTENT',
        action: 'POLL_ASSIGNED_TICKETS',
        requestId: reqId,
        _nonce: getBridgeNonce(),
        payload: {}
      }, '*');
    });
  }

  // ==========================================================================
  // BLOQUE 5: DELIMITADOR GEOMÉTRICO Y SELECTORES DEL DOM DE LA PLATAFORMA
  // ==========================================================================
  function isElementInOurOverlay(el) {
    if (!el) return false;
    const widget = document.getElementById('lucario-container');
    const pill = document.getElementById('lucario-disabled-pill');
    const toast = document.getElementById('lc-toast');
    if (widget && widget.contains(el)) return true;
    if (pill && pill.contains(el)) return true;
    if (toast && toast.contains(el)) return true;
    return false;
  }

  function getAsignadosColumnInfo() {
    const allEls = Array.from(document.querySelectorAll('div, span, a, button, li'));
    let asignadosEl = null;
    let assignedCount = 0;

    for (const el of allEls) {
      if (isElementInOurOverlay(el)) continue;
      if (el.offsetParent === null) continue;
      const txt = (el.innerText || '').trim();
      const match = txt.match(/^Asignados\s*\((\d+)\)$/i);
      if (match) {
        asignadosEl = el;
        assignedCount = parseInt(match[1], 10);
        break;
      }
    }

    if (!asignadosEl) {
      return null;
    }

    const tabRect = asignadosEl.getBoundingClientRect();

    let tabBar = asignadosEl.parentElement;
    let colLeft = Math.max(30, tabRect.left - 15);
    let colRight = Math.max(tabRect.right + 140, 240);
    let tabBarBottom = tabRect.bottom;

    for (let i = 0; i < 6; i++) {
      if (!tabBar || tabBar === document.body) break;
      const r = tabBar.getBoundingClientRect();
      const t = (tabBar.innerText || '');
      if (t.includes('Pausados') && r.width >= 140 && r.width <= 450) {
        colLeft = r.left;
        colRight = r.right;
        if (r.height < 80) {
          tabBarBottom = r.bottom;
        }
        break;
      }
      tabBar = tabBar.parentElement;
    }

    let leftColumnContainer = asignadosEl.parentElement;
    for (let i = 0; i < 7; i++) {
      if (!leftColumnContainer || leftColumnContainer === document.body) break;
      const r = leftColumnContainer.getBoundingClientRect();
      if (r.height > 260 && r.width >= 140 && r.width <= 460) {
        colLeft = r.left;
        colRight = r.right;
        break;
      }
      leftColumnContainer = leftColumnContainer.parentElement;
    }

    return {
      asignadosEl,
      assignedCount,
      colLeft,
      colRight,
      tabBarBottom,
      leftColumnContainer: leftColumnContainer || document.body
    };
  }

  function getChatColumnBounds() {
    let minLeft = 140;
    let maxRight = window.innerWidth;

    const asigInfo = getAsignadosColumnInfo();
    if (asigInfo) {
      minLeft = Math.max(120, asigInfo.colRight - 5);
    }

    const allEls = Array.from(document.querySelectorAll('div, span, a, button'));
    for (const el of allEls) {
      if (isElementInOurOverlay(el)) continue;
      const txt = (el.innerText || '').trim();
      if (txt === 'Vincular' || txt === 'Información' || txt === 'Variables') {
        const r = el.getBoundingClientRect();
        if (r.left > window.innerWidth * 0.45) {
          let panel = el.parentElement;
          for (let i = 0; i < 6; i++) {
            if (!panel || panel === document.body) break;
            const pr = panel.getBoundingClientRect();
            if (pr.height > 250 && pr.left > minLeft + 150) {
              maxRight = Math.min(maxRight, pr.left + 10);
              break;
            }
            panel = panel.parentElement;
          }
        }
      }
    }

    return { minLeft, maxRight };
  }

  function findChatMessagesScrollContainer() {
    const { minLeft, maxRight } = getChatColumnBounds();
    const allDivs = Array.from(document.querySelectorAll('div'));

    let bestCandidate = null;
    let maxScore = 0;

    for (const div of allDivs) {
      if (isElementInOurOverlay(div)) continue;
      if (div.offsetParent === null) continue;

      const rect = div.getBoundingClientRect();
      if (rect.left < minLeft - 30 || rect.right > maxRight + 40) continue;
      if (div.clientHeight < 140 || div.clientWidth < 160) continue;

      const style = window.getComputedStyle(div);
      const overflowY = style.overflowY;
      const isScrollable = (overflowY === 'auto' || overflowY === 'scroll');

      const text = (div.innerText || '').toLowerCase();
      const hasChatIndicators =
        text.includes('mensaje entregado') ||
        text.includes('submotivo:') ||
        text.includes('hola, soy el') ||
        text.includes('hola técnico') ||
        text.includes('asignado a holding') ||
        div.querySelectorAll('img, video').length > 0;

      if (hasChatIndicators && isScrollable) {
        const score = div.clientHeight * (div.scrollHeight > div.clientHeight ? 3 : 1);
        if (score > maxScore) {
          maxScore = score;
          bestCandidate = div;
        }
      }
    }

    return bestCandidate;
  }

  // Recolectar datos completos del ticket por API sin mover el scroll de la pantalla
  async function scrollChatAndCollectFullData(explicitTicketNum = null) {
    const meta = getActiveTicketMeta(explicitTicketNum);
    if (meta && meta.conversationid) {
      await fetchConversationDetailsViaBridge(meta.conversationid, meta.personid);
    }

    const scrollContainer = findChatMessagesScrollContainer();
    let collectedText = getApiCollectedTextForTicket(explicitTicketNum) || '';

    if (scrollContainer && (!explicitTicketNum || explicitTicketNum === getCurrentTicketNumber())) {
      collectedText += '\n' + (scrollContainer.innerText || '');
    }

    const detected = scanScreenForSubmotivo(collectedText, explicitTicketNum);
    const contextStats = await analyzeFullTicketContext(detected, collectedText, explicitTicketNum);

    return { detected, contextStats };
  }

  // Esperar hasta 3.5 segundos a que carguen los mensajes y la caja de texto cuando recién se abre un ticket

  // ==========================================================================
  // BLOQUE 6: ANÁLISIS DE IMÁGENES EN CANVAS (TOA VS EQUIPO/CINTILLO)
  // ==========================================================================
  function getChatAttachmentImages() {
    const { minLeft, maxRight } = getChatColumnBounds();
    const allImgs = Array.from(document.querySelectorAll('img'));

    return allImgs.filter(img => {
      if (isElementInOurOverlay(img)) return false;
      if (img.offsetParent === null) return false;
      const rect = img.getBoundingClientRect();
      if (rect.left < minLeft - 20 || rect.left > maxRight - 30) return false;
      if (rect.width < 95 || rect.height < 95) return false;
      const src = (img.src || '').toLowerCase();
      if (!src || src.includes('avatar') || src.includes('emoji') || src.includes('logo') || src.includes('profile')) return false;
      return true;
    });
  }

  async function waitForChatImagesToLoad(imgs, maxWaitMs = 1500) {
    const pending = imgs.filter(img => !img.complete || img.naturalWidth === 0);
    if (pending.length === 0) return;

    await Promise.race([
      Promise.all(
        pending.map(img => new Promise(res => {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
        }))
      ),
      sleep(maxWaitMs)
    ]);
  }

  function hasVideoInChat() {
    const { minLeft, maxRight } = getChatColumnBounds();
    const videos = Array.from(
      document.querySelectorAll('video, a[href*=".mp4"], a[href*=".mov"], a[href*=".3gp"], [class*="video-player"], [class*="video_message"]')
    ).filter(el => {
      if (isElementInOurOverlay(el)) return false;
      if (el.offsetParent === null) return false;
      const r = el.getBoundingClientRect();
      return r.left >= minLeft - 20 && r.left <= maxRight;
    });
    return videos.length > 0;
  }

  function analyzePixelsFromImageSource(imgSource) {
    const SIZE = 120;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgSource, 0, 0, SIZE, SIZE);

    const imgData = ctx.getImageData(0, 0, SIZE, SIZE).data;
    let flatStrictCount = 0;
    let totalPairs = 0;
    let uiBgCount = 0;
    let darkUiCount = 0;
    const totalPixels = SIZE * SIZE;

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const idx = (y * SIZE + x) * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];

        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;

        if (sat <= 14 && minC > 130) {
          uiBgCount++;
        } else if (sat <= 12 && maxC < 45) {
          darkUiCount++;
        }

        if (x < SIZE - 1) {
          const idxNext = (y * SIZE + (x + 1)) * 4;
          const r2 = imgData[idxNext];
          const g2 = imgData[idxNext + 1];
          const b2 = imgData[idxNext + 2];
          const diff = Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2);
          if (diff <= 3) {
            flatStrictCount++;
          }
          totalPairs++;
        }
      }
    }

    const flatStrictRatio = flatStrictCount / totalPairs;
    const uiBgRatio = uiBgCount / totalPixels;
    const darkUiRatio = darkUiCount / totalPixels;

    const isAppScreenshot =
      (flatStrictRatio >= 0.55 && uiBgRatio >= 0.25) ||
      uiBgRatio >= 0.45 ||
      (flatStrictRatio >= 0.68 && (uiBgRatio + darkUiRatio) >= 0.40);

    return {
      type: isAppScreenshot ? 'app_screenshot' : 'equipment_photo',
      flatStrictRatio,
      uiBgRatio
    };
  }

  function classifyImageUrlInMemory(src) {
    return new Promise((resolve) => {
      if (!src) {
        resolve({ type: 'unknown' });
        return;
      }
      if (imageClassificationCache.has(src)) {
        resolve(imageClassificationCache.get(src));
        return;
      }

      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve(val);
      };

      const timeoutId = setTimeout(() => {
        finish({ type: 'equipment_photo' });
      }, 2200);

      const fallbackDirectImgLoad = () => {
        try {
          const directImg = new Image();
          directImg.onload = () => {
            try {
              const res = analyzePixelsFromImageSource(directImg);
              imageClassificationCache.set(src, res);
              finish(res);
            } catch (corsErr) {
              const w = directImg.naturalWidth || 1;
              const h = directImg.naturalHeight || 1;
              const isVerticalPhoneScreen = (h / w) >= 1.55;
              const res = { type: isVerticalPhoneScreen ? 'app_screenshot' : 'equipment_photo' };
              imageClassificationCache.set(src, res);
              finish(res);
            }
          };
          directImg.onerror = () => finish({ type: 'equipment_photo' });
          directImg.src = src;
        } catch (e) {
          finish({ type: 'equipment_photo' });
        }
      };

      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ action: "fetchImageAsDataUrl", url: src }, (response) => {
            if (chrome.runtime.lastError || !response || !response.ok || !response.dataUrl) {
              fallbackDirectImgLoad();
              return;
            }
            const tempImg = new Image();
            tempImg.onload = () => {
              try {
                const res = analyzePixelsFromImageSource(tempImg);
                imageClassificationCache.set(src, res);
                finish(res);
              } catch (e) {
                fallbackDirectImgLoad();
              }
            };
            tempImg.onerror = () => fallbackDirectImgLoad();
            tempImg.src = response.dataUrl;
          });
        } catch (err) {
          fallbackDirectImgLoad();
        }
      } else {
        fallbackDirectImgLoad();
      }
    });
  }

  function classifySingleImageElement(imgEl) {
    return new Promise((resolve) => {
      const src = imgEl.src;
      if (!src) {
        resolve({ type: 'unknown' });
        return;
      }

      if (imageClassificationCache.has(src)) {
        resolve(imageClassificationCache.get(src));
        return;
      }

      try {
        if (imgEl.complete && imgEl.naturalWidth > 0) {
          const res = analyzePixelsFromImageSource(imgEl);
          imageClassificationCache.set(src, res);
          resolve(res);
          return;
        }
      } catch (corsErr) {}

      classifyImageUrlInMemory(src).then((res) => {
        if (res && res.type !== 'unknown') {
          resolve(res);
        } else {
          const w = imgEl.naturalWidth || imgEl.clientWidth || 1;
          const h = imgEl.naturalHeight || imgEl.clientHeight || 1;
          const isVerticalPhoneScreen = (h / w) >= 1.55;
          resolve({ type: isVerticalPhoneScreen ? 'app_screenshot' : 'equipment_photo' });
        }
      });
    });
  }

  function getCentralChatOnlyText(extraCollectedText = '', explicitTicketNum = null, forceApiOnly = false) {
    const apiText = getApiCollectedTextForTicket(explicitTicketNum);
    const baseText = (extraCollectedText || '') + (apiText ? '\n' + apiText : '');

    if (forceApiOnly) {
      return baseText;
    }

    const visibleDomTkt = getVisibleDomHeaderTicketNumber();
    if (explicitTicketNum && visibleDomTkt && String(explicitTicketNum).trim() !== String(visibleDomTkt).trim()) {
      return baseText;
    }
    if (explicitTicketNum && !visibleDomTkt) {
      return baseText;
    }

    const scrollContainer = findChatMessagesScrollContainer();
    if (scrollContainer) {
      return baseText + '\n' + (scrollContainer.innerText || '');
    }

    const { minLeft, maxRight } = getChatColumnBounds();
    const nodes = Array.from(document.querySelectorAll('div, p, span'));
    let chatText = baseText;

    for (const node of nodes) {
      if (isElementInOurOverlay(node)) continue;
      if (node.offsetParent === null) continue;
      if (node.children.length > 4) continue;
      const r = node.getBoundingClientRect();
      if (r.left >= minLeft && r.right <= maxRight && r.top > 95 && r.bottom < window.innerHeight - 40) {
        const t = (node.innerText || '').trim();
        if (t) chatText += '\n' + t;
      }
    }

    return chatText;
  }

  function analyzeTechnicianExtraText(detected, extraCollectedText = '', explicitTicketNum = null, forceApiOnly = false) {
    const rawChatText = getCentralChatOnlyText(extraCollectedText, explicitTicketNum, forceApiOnly);

    let cleaned = rawChatText
      .replace(/Hola,\s*soy\s*el\s*t[eé]cnico[\s\S]*?Submotivo\s*:\s*[^\r\n]+/gi, ' ')
      .replace(/Te estamos contactando con un asesor especializado[^\r\n]*/gi, ' ')
      .replace(/ASIGNADO A HOLDING[^\r\n]*/gi, ' ')
      .replace(/REASIGNADO DE HOLDING[^\r\n]*/gi, ' ')
      .replace(/MENSAJE ENTREGADO[^\r\n]*/gi, ' ')
      .replace(/Esta conversaci[oó]n se encuentra bloqueada[^\r\n]*/gi, ' ')
      .replace(/Ticket\s*:\s*\d+/gi, ' ')
      .replace(/Hola T[eé]cnico,\s*Procederemos con la atenci[oó]n\.?/gi, ' ')
      .replace(/enviar error de toa/gi, ' ')
      .replace(/enviar captura de reenvio desde su toa/gi, ' ')
      .replace(/enviar captura de imagen de fat\/tap y cintillos/gi, ' ')
      .replace(/enviar captura de imagen de fat\/tap/gi, ' ')
      .replace(/enviar cintillos/gi, ' ')
      .replace(/enviar imagen del repetidor/gi, ' ')
      .replace(/enviar motivo de sot de manto/gi, ' ')
      .replace(/enviar evidencias porfavor/gi, ' ')
      .replace(/un momento/gi, ' ')
      .replace(/se revisa/gi, ' ')
      .replace(/\b\d{1,2}:\d{2}\b/g, ' ');

    const sotStr = detected?.sot ? String(detected.sot) : '';
    const ticketStr = detected?.ticketNum ? String(detected.ticketNum) : '';

    const numberMatches = cleaned.match(/\b\d{6,9}\b/g) || [];
    const uniqueCintillos = new Set(
      numberMatches.filter(num => {
        if (num === sotStr || num === ticketStr) return false;
        if (num.length === 9 && num.startsWith('9')) return false;
        return true;
      })
    );

    const hasCintillosNumbers = uniqueCintillos.size >= 1;

    const textWithoutNumbers = cleaned
      .replace(/\b\d+\b/g, ' ')
      .replace(/\b(hola|buenas|tardes|dias|noches|buen|dia|por|favor|apoyo|gracias|estimado|asesor|con|la|el|de|en|su|para|activacion|consulta|cintillos|reenvio|mesh|manto|pext|text)\b/gi, ' ')
      .replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/g, ' ')
      .trim();  

    const hasExplanationText = textWithoutNumbers.length >= 8;

    return {
      hasCintillosNumbers,
      cintilloCount: uniqueCintillos.size,
      hasExplanationText
    };
  }

  async function analyzeFullTicketContext(detected, extraCollectedText = '', explicitTicketNum = null, explicitInteractions = null, forceApiOnly = false) {
    const tNum = explicitTicketNum || detected?.ticketNum || getCurrentTicketNumber();
    const visibleDomTkt = getVisibleDomHeaderTicketNumber();
    const isCurrentlyOpenOnScreen =
      !forceApiOnly && (!explicitTicketNum || (visibleDomTkt && String(explicitTicketNum).trim() === String(visibleDomTkt).trim()));

    let appScreenshots = 0;
    let equipmentPhotos = 0;
    let hasVideo = false;
    const processedUrls = new Set();

    // 1. Analizar imágenes y videos desde el JSON de la API (UFN_CONVERSATION_SEL_INTERACTION) del ticket actual
    const meta = getActiveTicketMeta(tNum);
    const convId = meta?.conversationid || 0;
    const rawInteractions = Array.isArray(explicitInteractions) && explicitInteractions.length > 0
      ? explicitInteractions
      : (convId && apiInteractionsByConvId.has(Number(convId)) ? (apiInteractionsByConvId.get(Number(convId)) || []) : []);
    const currentInteractions = getCurrentTicketInteractionsSlice(rawInteractions);

    for (const item of currentInteractions) {
      if (!item || item.usertype === 'ASESOR' || item.usertype === 'BOT' || item.interactiontype === 'LOG') continue;
      const iType = String(item.interactiontype || '').toLowerCase();
      const iText = String(item.interactiontext || '').trim();

      if (iType.includes('video') || /\.(mp4|mov|3gp|avi|webm)(\?|$)/i.test(iText)) {
        hasVideo = true;
        continue;
      }

      const isImgInteraction =
        iType.includes('image') ||
        iType.includes('photo') ||
        iType.includes('img') ||
        /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(iText) ||
        (iType !== 'text' && /^https?:\/\//i.test(iText));

      if (isImgInteraction) {
        const urlMatch = iText.match(/https?:\/\/[^\s"'<>]+/i);
        if (urlMatch && urlMatch[0]) {
          const imgUrl = urlMatch[0];
          processedUrls.add(imgUrl);
          const cls = await classifyImageUrlInMemory(imgUrl);
          if (cls.type === 'app_screenshot') {
            appScreenshots++;
          } else {
            equipmentPhotos++;
          }
        } else {
          equipmentPhotos++;
        }
      }
    }

    // 2. Solo si el ticket está literalmente abierto en la pantalla actual, complementar con las imágenes visibles
    if (isCurrentlyOpenOnScreen) {
      const imgs = getChatAttachmentImages();
      await waitForChatImagesToLoad(imgs, 1200);
      for (const img of imgs) {
        if (img.src && processedUrls.has(img.src)) continue;
        const result = await classifySingleImageElement(img);
        if (result.type === 'app_screenshot') {
          appScreenshots++;
        } else {
          equipmentPhotos++;
        }
      }
      if (hasVideoInChat()) {
        hasVideo = true;
      }
    }

    const totalImages = appScreenshots + equipmentPhotos;
    const extraTextStats = analyzeTechnicianExtraText(detected, extraCollectedText, tNum, forceApiOnly);

    return {
      totalImages,
      hasAnyImage: totalImages > 0,
      appScreenshots,
      equipmentPhotos,
      hasAppScreenshot: appScreenshots > 0,
      hasVideo,
      hasCintillosNumbers: extraTextStats.hasCintillosNumbers,
      cintilloCount: extraTextStats.cintilloCount,
      hasExplanationText: extraTextStats.hasExplanationText
    };
  }

  // ==========================================================================
  // BLOQUE 7: REGLAS DE DECISIÓN DEL 2° MENSAJE SEGÚN SUBMOTIVO Y EVIDENCIAS
  // ==========================================================================
  function capitalizeFirstLetter(str) {
    const s = String(str || '').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function resolveSecondMessage(rule, stats) {
    if (!rule) return null;
    if (!stats) return capitalizeFirstLetter(rule.defaultQuestion);

    switch (rule.id) {
      case "activaciones":
        return stats.hasAppScreenshot ? "Un momento" : "Enviar error de toa";

      case "reenvio":
        return stats.hasAppScreenshot ? "Un momento" : "Enviar captura de reenvio desde su toa";

      case "mesh":
        return stats.hasAnyImage ? "Un momento" : "Enviar imagen del repetidor";

      case "cintillos":
        if (stats.hasCintillosNumbers && !stats.hasAnyImage) {
          return "Enviar captura de imagen de Fat/Tap";
        }
        if (!stats.hasCintillosNumbers && stats.hasAnyImage) {
          return "Enviar cintillos";
        }
        if (stats.hasCintillosNumbers && stats.hasAnyImage) {
          return "Un momento";
        }
        return "Enviar captura de imagen de Fat/Tap y cintillos";

      case "manto":
        if (stats.hasVideo || stats.hasAnyImage || stats.hasExplanationText) {
          return "Se revisa";
        }
        return "Enviar motivo de sot de manto";

      case "pext":
        if (stats.hasAnyImage || stats.hasVideo) {
          return "Se revisa";
        }
        return "Enviar evidencias porfavor";

      default:
        return capitalizeFirstLetter(rule.defaultQuestion);
    }
  }

  function buildContextSummaryHtml(rule, stats) {
    if (!rule || !stats) return '';

    switch (rule.id) {
      case "activaciones":
      case "reenvio":
        if (stats.hasAppScreenshot) {
          return `<div class="lc-ctx-note ok">Captura App TOA detectada${stats.equipmentPhotos > 0 ? ` (${stats.equipmentPhotos} foto de equipo ignorada)` : ''} ➔ <b>"Un momento"</b></div>`;
        }
        if (stats.equipmentPhotos > 0) {
          return `<div class="lc-ctx-note warn">Solo foto de equipo (${stats.equipmentPhotos}) sin captura App TOA ➔ Pedirá captura</div>`;
        }
        return `<div class="lc-ctx-note info">Sin captura de App TOA ➔ Pedirá captura</div>`;

      case "mesh":
        if (stats.hasAnyImage) {
          return `<div class="lc-ctx-note ok">Imagen de repetidor detectada (${stats.totalImages}) ➔ <b>"Un momento"</b></div>`;
        }
        return `<div class="lc-ctx-note info">Sin imagen de repetidor ➔ <b>"Enviar imagen del repetidor"</b></div>`;

      case "cintillos":
        if (stats.hasCintillosNumbers && !stats.hasAnyImage) {
          return `<div class="lc-ctx-note warn">Cintillos detectados (${stats.cintilloCount} núm.) pero falta foto ➔ <b>"Enviar captura de imagen de Fat/Tap"</b></div>`;
        }
        if (!stats.hasCintillosNumbers && stats.hasAnyImage) {
          return `<div class="lc-ctx-note warn">Foto detectada pero faltan números ➔ <b>"Enviar cintillos"</b></div>`;
        }
        if (stats.hasCintillosNumbers && stats.hasAnyImage) {
          return `<div class="lc-ctx-note ok">Foto + Cintillos (${stats.cintilloCount}) completos ➔ <b>"Un momento"</b></div>`;
        }
        return `<div class="lc-ctx-note info">Sin foto ni cintillos ➔ <b>"Enviar captura de imagen de Fat/Tap y cintillos"</b></div>`;

      case "manto":
        if (stats.hasVideo || stats.hasAnyImage || stats.hasExplanationText) {
          return `<div class="lc-ctx-note ok">Evidencia/motivo detectado en chat ➔ <b>"Se revisa"</b></div>`;
        }
        return `<div class="lc-ctx-note info">Sin video, imagen ni explicación ➔ <b>"Enviar motivo de sot de manto"</b></div>`;

      case "pext":
        if (stats.hasAnyImage || stats.hasVideo) {
          return `<div class="lc-ctx-note ok">Imágenes de evidencia detectadas (${stats.totalImages}) ➔ <b>"Se revisa"</b></div>`;
        }
        return `<div class="lc-ctx-note info">Sin imágenes de evidencia ➔ <b>"Enviar evidencias porfavor"</b></div>`;

      default:
        return '';
    }
  }

  // ==========================================================================
  // BLOQUE 8: MANIPULACIÓN DEL INPUT Y ENVÍO DE MENSAJES (DOM & API)
  // ==========================================================================
  function isConversationBlockedByHSM() {
    const bodyText = normalizeText(document.body.innerText || '');
    return bodyText.includes("esta conversacion se encuentra bloqueada hasta que el cliente responda");
  }

  function isAnyTicketCurrentlyOpenInCenter() {
    if (getCurrentTicketNumber()) return true;
    if (findChatInput()) return true;
    if (isConversationBlockedByHSM()) return true;
    return false;
  }

  function findChatInput() {
    const textareas = Array.from(document.querySelectorAll('textarea'));
    for (const ta of textareas) {
      if (isElementInOurOverlay(ta)) continue;
      if (ta.offsetParent !== null && !ta.disabled && !ta.readOnly) {
        return { element: ta, type: 'textarea' };
      }
    }

    const editables = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    for (const ed of editables) {
      if (isElementInOurOverlay(ed)) continue;
      if (ed.offsetParent !== null) {
        return { element: ed, type: 'contenteditable' };
      }
    }

    const inputs = Array.from(document.querySelectorAll('input[type="text"], input:not([type])'));
    for (const inp of inputs) {
      if (isElementInOurOverlay(inp)) continue;
      if (inp.offsetParent === null || inp.disabled || inp.readOnly) continue;
      const placeholder = (inp.placeholder || '').toLowerCase();
      if (
        placeholder.includes('mensaje') ||
        placeholder.includes('escribe') ||
        placeholder.includes('chat') ||
        placeholder.includes('responder') ||
        placeholder.includes('texto')
      ) {
        return { element: inp, type: 'input' };
      }
    }

    // Fallback: cualquier input de texto visible en la parte inferior central del chat
    const { minLeft, maxRight } = getChatColumnBounds();
    for (const inp of inputs) {
      if (isElementInOurOverlay(inp)) continue;
      if (inp.offsetParent === null || inp.disabled || inp.readOnly) continue;
      const r = inp.getBoundingClientRect();
      if (r.left >= minLeft - 20 && r.right <= maxRight + 20 && r.top > window.innerHeight * 0.65) {
        return { element: inp, type: 'input' };
      }
    }

    return null;
  }

  // Espera hasta 3 segundos a que la caja de texto esté lista y habilitada
  async function waitForChatInputReady(maxWaitMs = 3000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      if (isConversationBlockedByHSM()) return null;
      const target = findChatInput();
      if (target && target.element) return target;
      await sleep(150);
    }
    return findChatInput();
  }

  function findSendButtonNearInput(inputElement) {
    if (!inputElement) return null;

    let footerContainer = inputElement.parentElement;
    for (let level = 0; level < 5; level++) {
      if (!footerContainer || footerContainer === document.body) break;
      const candidates = Array.from(
        footerContainer.querySelectorAll('button, [role="button"], a, i[class*="send"], i[class*="paper-plane"], span[class*="send"], mat-icon, svg')
      ).filter(el => {
        if (isElementInOurOverlay(el)) return false;
        if (el.offsetParent === null || el.disabled) return false;
        return true;
      });

      for (const el of candidates) {
        const clickable = el.closest('button, [role="button"], a') || el;
        if (clickable.disabled) continue;
        const descriptor = (
          (clickable.getAttribute('aria-label') || '') + ' ' +
          (clickable.getAttribute('title') || '') + ' ' +
          (clickable.getAttribute('mattooltip') || '') + ' ' +
          (clickable.className || '') + ' ' +
          (clickable.innerText || '') + ' ' +
          (clickable.innerHTML || '')
        ).toLowerCase();

        if (
          descriptor.includes('send') ||
          descriptor.includes('enviar') ||
          descriptor.includes('paper-plane') ||
          descriptor.includes('fa-paper-plane') ||
          descriptor.includes('mdi-send') ||
          clickable.getAttribute('type') === 'submit'
        ) {
          return clickable;
        }
      }

      // Nunca pulsar un boton cualquiera por cercania: podria ser cerrar, adjuntar u otra accion.

      footerContainer = footerContainer.parentElement;
    }

    return null;
  }

  // Escribir texto en la caja de texto activando todos los listeners de Angular / React / Vue
  function setInputValue(target, text) {
    if (!target || !target.element) return false;
    const { element, type } = target;

    // 1. Hacer clic y enfocar la caja de texto primero
    simulateRealClick(element);
    element.focus();

    if (type === 'textarea' || type === 'input') {
      const proto = type === 'textarea' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

      if (valueSetter) {
        valueSetter.call(element, text);
      } else {
        element.value = text;
      }

      element.dispatchEvent(new Event('focus', { bubbles: true }));
      element.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      // Disparar keyup de una letra normal para que Angular habilite el botón Enviar si depende de (keyup)
      element.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', keyCode: 65, bubbles: true }));
    } else if (type === 'contenteditable') {
      element.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
      element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      element.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', keyCode: 65, bubbles: true }));
    }

    return true;
  }

  function getInputCurrentText(target) {
    if (!target || !target.element) return '';
    if (target.type === 'textarea' || target.type === 'input') {
      return (target.element.value || '').trim();
    }
    return (target.element.innerText || '').trim();
  }

  function simulateRealClick(el) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;

    const eventInit = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
      button: 0,
      buttons: 1
    };

    try {
      el.dispatchEvent(new PointerEvent('pointerdown', eventInit));
      el.dispatchEvent(new MouseEvent('mousedown', eventInit));
      el.dispatchEvent(new PointerEvent('pointerup', eventInit));
      el.dispatchEvent(new MouseEvent('mouseup', eventInit));
    } catch (e) {}
    el.click();
  }

  function simulateEnterKey(el) {
    if (!el) return;
    el.focus();
    const keyOpts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      charCode: 13,
      bubbles: true,
      cancelable: true
    };
    el.dispatchEvent(new KeyboardEvent('keydown', keyOpts));
    el.dispatchEvent(new KeyboardEvent('keypress', keyOpts));
    el.dispatchEvent(new KeyboardEvent('keyup', keyOpts));

    // NO invocar requestSubmit(): Laraigo puede enviar con Enter y se duplicaria el envio.
  }

  // Enviar mensaje priorizando la API directa (/api/ticket/reply) para no tocar la caja de texto ni interrumpir al usuario
  async function pasteAndSendSingleMessage(text, callback, forceManual = false, domFirst = false) {
    const norm = normalizeText(text);
    const isGreeting = norm.includes('hola tecnico') || norm.includes('procederemos');
    const currentTkt = getCurrentTicketNumber();
    const meta = getActiveTicketMeta(currentTkt);
    const cId = meta?.conversationid || reduxSelectedConvId || null;

    // Protección férrea contra typing en DOM de mensajes ya enviados
    if (!forceManual) {
      if (isGreeting && (doesCurrentChatAlreadyHaveGreeting() || wasTicketAlreadyGreeted(null, currentTkt, cId))) {
        if (callback) callback(true);
        return true;
      }
      if (!isGreeting && wasTicketAlreadyAnsweredInStorage(null, currentTkt, null, cId).answered) {
        if (callback) callback(true);
        return true;
      }
    }

    // 1. Envío por API (salvo domFirst: se escribe directamente en la caja del chat, como un clic manual)
    if (!domFirst) {
      const apiSentFirst = await sendMessageViaApi(text, null, null, forceManual);
      if (apiSentFirst === null) {
        showToast('No se confirmó el envío; revisa el chat antes de reintentar', 'warning');
        if (callback) callback(false);
        return false; // No hacer segundo intento DOM cuando el resultado API es incierto.
      }
      if (apiSentFirst) {
        clearWaitingTimerOnTicketDom(getCurrentTicketNumber());
        if (callback) callback(true);
        return true;
      }
    }

    // 2. Respaldo por DOM: verificar que el asesor no cambió de conversación.
    const originalTicket = currentTkt ? String(currentTkt).trim() : '';
    const originalConversation = cId ? Number(cId) : 0;
    const sameChat = () => {
      const selectedTicket = String(getCurrentTicketNumber() || '').trim();
      const selectedConv = Number(getActiveTicketMeta(selectedTicket)?.conversationid || reduxSelectedConvId || 0);
      return (!originalTicket || originalTicket === selectedTicket) &&
        (!originalConversation || !selectedConv || originalConversation === selectedConv);
    };
    if (!sameChat()) return false;
    const initialTarget = await waitForChatInputReady(2800);
    if (!sameChat()) return false;
    if (!initialTarget) {
      showToast("No se encontró la caja de chat habilitada", "warning");
      if (callback) callback(false);
      return false;
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      if (!sameChat()) return false;
      const target = findChatInput() || initialTarget;
      if (!target || !target.element) break;

      const currentVal = getInputCurrentText(target);
      if (attempt === 1 || currentVal.length === 0) {
        setInputValue(target, text);
      } else {
        target.element.focus();
        target.element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
        target.element.dispatchEvent(new Event('change', { bubbles: true }));
      }

      await sleep(180);
      if (!sameChat()) return false;

      // 1. Intentar envío por tecla Enter y dar margen suficiente para que React limpie el input
      simulateEnterKey(target.element);
      await sleep(480);

      if (getInputCurrentText(target).length === 0) {
        if (callback) callback(true);
        return true;
      }

      // 2. Si el texto sigue en la caja, hacer clic en el botón Enviar junto al input (sin mezclar con API para no duplicar)
      const sendBtn = sameChat() ? findSendButtonNearInput(target.element) : null;
      if (sendBtn) {
        simulateRealClick(sendBtn);
        await sleep(500);
        if (getInputCurrentText(target).length === 0) {
          if (callback) callback(true);
          return true;
        }
      }

      await sleep(250);
    }

    // Comprobación final
    const finalTarget = findChatInput() || initialTarget;
    const sentOk = finalTarget ? getInputCurrentText(finalTarget).length === 0 : false;
    if (callback) callback(sentOk);
    return sentOk;
  }

  // ==============================================================
  // ENVÍO INTELIGENTE EN 2 PASOS:
  // 1° INMEDIATO (0s): Manda SÍ O SÍ "Hola Técnico, Procederemos con la atención"
  // 2° ESPERA 5 SEGUNDOS: Da tiempo a que lleguen las fotos/cintillos/mensajes del técnico
  // 3° RE-ANALIZA EL CHAT COMPLETO y envía la 2° respuesta exacta
  // ==============================================================
  async function safeSendTwoStepSmartReply(ruleOrQuestion, detectedContext = null, force = false, onComplete = null, silentAuto = false) {
    if (isDisabledInThisTab) return false;

    if (isSendingLock) {
      if (!silentAuto) showToast("Envío o espera de 5s en curso...", "warning");
      if (onComplete) onComplete(false);
      return false;
    }

    if (isConversationBlockedByHSM()) {
      if (!silentAuto) showToast("Conversación bloqueada por HSM", "warning");
      if (onComplete) onComplete(false);
      return false;
    }

    const initialDetected = detectedContext || scanScreenForSubmotivo();
    const initialSot = initialDetected?.sot || null;
    const initialTicketNum = initialDetected?.ticketNum || getCurrentTicketNumber();
    const initialSig = initialDetected?.signature || null;
    const cleanInitTkt = initialTicketNum ? String(initialTicketNum).trim() : null;
    const activeMeta = getActiveTicketMeta(initialTicketNum);
    const activeConvId = activeMeta?.conversationid || reduxSelectedConvId || lastOpenedConvId || null;

    // Evitar colisión si el motor de 2° plano ya está procesando este ticket o conversación
    if (
      (cleanInitTkt && backgroundTicketsInProgress.has(cleanInitTkt)) ||
      (activeConvId && backgroundConvsInProgress.has(Number(activeConvId)))
    ) {
      if (onComplete) onComplete(false);
      return false;
    }

    const target = await waitForChatInputReady(2500);
    if (!target && !activeMeta) {
      if (!silentAuto) showToast("Abre un chat habilitado primero", "warning");
      if (onComplete) onComplete(false);
      return false;
    }

    if (!force) {
      if (doesCurrentChatAlreadyHaveSecondQuestion()) {
        if (!silentAuto) {
          askAgentConfirmation(
            `Este chat ya tiene la respuesta enviada en pantalla. ¿Seguro que deseas volver a enviar?`,
            () => safeSendTwoStepSmartReply(ruleOrQuestion, initialDetected, true, onComplete)
          );
        }
        return false;
      }

      const storageCheck = wasTicketAlreadyAnsweredInStorage(initialSot, initialTicketNum, initialSig, activeConvId);
      if (storageCheck.answered) {
        if (!silentAuto) {
          askAgentConfirmation(
            `Filtro Anti-Duplicado: ${storageCheck.reason} ¿Deseas enviarlo de todas formas?`,
            () => safeSendTwoStepSmartReply(ruleOrQuestion, initialDetected, true, onComplete)
          );
        }
        return false;
      }
    }

    isSendingLock = true;
    if (cleanInitTkt) backgroundTicketsInProgress.add(cleanInitTkt);
    if (activeConvId) backgroundConvsInProgress.add(Number(activeConvId));
    const releaseLocks = () => {
      isSendingLock = false;
      if (cleanInitTkt) backgroundTicketsInProgress.delete(cleanInitTkt);
      if (activeConvId) backgroundConvsInProgress.delete(Number(activeConvId));
    };

    const badge = document.getElementById('lc-scanner-status');

    if (activeConvId && !apiInteractionsByConvId.has(Number(activeConvId))) {
      await fetchConversationDetailsViaBridge(activeConvId, activeMeta?.personid, initialTicketNum);
    }
    const cachedIntsBeforeStep1 = activeConvId ? (apiInteractionsByConvId.get(Number(activeConvId)) || []) : [];

    const greetingAlreadyPresent =
      doesCurrentChatAlreadyHaveGreeting() ||
      wasTicketAlreadyGreeted(initialSot, initialTicketNum, activeConvId) ||
      doesInteractionsListHaveGreeting(cachedIntsBeforeStep1) ||
      doesInteractionsListAlreadyContainMessage(cachedIntsBeforeStep1, INITIAL_CONTACT_TEXT) ||
      doesDomChatContainMessage(INITIAL_CONTACT_TEXT);

    // PASO 1: Enviar el saludo DE INMEDIATO (0s) SOLO si aún no fue enviado en este ticket
    if (!greetingAlreadyPresent && !isGreetingPaused) {
      showToast(`1/2 Enviando saludo inmediato...`, "info");
      if (badge) badge.innerText = ` Enviando saludo inmediato...`;

      const step1Success = await pasteAndSendSingleMessage(INITIAL_CONTACT_TEXT, null, false);

      if (!step1Success) {
        showToast("No se pudo confirmar el envío del saludo, reintentará...", "warning");
        releaseLocks();
        if (onComplete) onComplete(false);
        return false;
      }
      markTicketAsGreeted(initialSot, initialTicketNum, activeConvId);
    } else if (greetingAlreadyPresent) {
      markTicketAsGreeted(initialSot, initialTicketNum, activeConvId);
      showToast(`Saludo ya enviado previamente. Evaluando 2° mensaje...`, "info");
    }

    // PASO 2: Esperar 5 segundos (si recién se envió el saludo)
    const totalSeconds = greetingAlreadyPresent ? 1 : Math.round(FOLLOW_UP_INTERVAL_MS / 1000);
    for (let remaining = totalSeconds; remaining >= 1; remaining--) {
      if (isDisabledInThisTab) {
        releaseLocks();
        if (onComplete) onComplete(false);
        return false;
      }
      if (badge) {
        badge.innerText = `Esperando ${remaining}s para recibir mensajes/fotos del técnico...`;
      }
      showToast(`Esperando mensajes del técnico (${remaining}s)...`, "info");

      if (remaining === 1) {
        await scrollChatAndCollectFullData();
      } else {
        await sleep(1000);
      }
    }

    const currentTicketAfterWait = getCurrentTicketNumber();
    if (initialTicketNum && currentTicketAfterWait && initialTicketNum !== currentTicketAfterWait) {
      showToast("Se cambió de chat durante la espera; cancelando 2° envío", "warning");
      releaseLocks();
      if (onComplete) onComplete(false);
      return false;
    }

    const freshDetected = scanScreenForSubmotivo() || initialDetected;
    const freshStats = await analyzeFullTicketContext(freshDetected);
    updateDetectedPreview(freshDetected, freshStats);

    const activeRule = typeof ruleOrQuestion === 'object' ? ruleOrQuestion : freshDetected?.rule;
    const secondMessageText = typeof ruleOrQuestion === 'string'
      ? ruleOrQuestion
      : resolveSecondMessage(activeRule, freshStats);

    if (!secondMessageText) {
      releaseLocks();
      if (onComplete) onComplete(false);
      return false;
    }

    const finalSot = freshDetected?.sot || initialSot;
    const finalTicket = freshDetected?.ticketNum || initialTicketNum;
    const finalSig = freshDetected?.signature || initialSig;
    const cachedIntsBeforeStep2 = activeConvId ? (apiInteractionsByConvId.get(Number(activeConvId)) || []) : [];

    // Verificar antes de enviar que el 2° mensaje no haya sido enviado ya en la conversación
    if (
      !force &&
      (doesCurrentChatAlreadyHaveSecondQuestion() ||
        doesInteractionsListHaveSecondQuestion(cachedIntsBeforeStep2) ||
        doesInteractionsListAlreadyContainMessage(cachedIntsBeforeStep2, secondMessageText) ||
        doesDomChatContainMessage(secondMessageText))
    ) {
      markTicketAsAnswered(finalSot, finalTicket, finalSig, activeConvId);
      releaseLocks();
      if (onComplete) onComplete(true);
      return true;
    }

    if (badge) {
      badge.innerText = `2/2 Enviando: "${secondMessageText}"`;
    }
    showToast(`2/2 Enviando: "${secondMessageText}"`, "info");

    const step2Success = await pasteAndSendSingleMessage(secondMessageText, null, Boolean(force));
    if (step2Success) {
      markTicketAsAnswered(finalSot, finalTicket, finalSig, activeConvId);
      showToast(`Atención completada${finalSot ? ' (SOT ' + finalSot + ')' : ''}`, "success");
    } else {
      showToast(`El 2° mensaje quedó en caja; verifica el envío`, "warning");
    }

    setTimeout(() => {
      releaseLocks();
      if (onComplete) onComplete(step2Success);
    }, 1200);

    return step2Success;
  }

  // ==========================================================================
  // BLOQUE 9: EXTRACCIÓN DE METADATOS ("Submotivo:", SOT, TICKET)
  // ==========================================================================
  function getVisibleDomHeaderTicketNumber() {
    if (reduxSelectedTicketNum) {
      return reduxSelectedTicketNum;
    }
    const bounds = typeof getChatColumnBounds === 'function' ? getChatColumnBounds() : null;
    const minLeft = bounds ? bounds.minLeft - 20 : 350;

    // Buscar el número de ticket únicamente dentro del panel central/chat, nunca en la barra lateral izquierda
    const candidates = document.querySelectorAll('[class*="header"], [class*="Header"], [class*="chat"], [class*="ticket"], h1, h2, h3, h4, h5, h6, span, p, div');
    for (const el of candidates) {
      if (isElementInOurOverlay(el)) continue;
      if (el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.left < minLeft || r.top > 260) continue;
      const txt = (el.innerText || '').trim();
      const m = txt.match(/\bTicket\s*:?\s*(\d{5,12})\b/i);
      if (m) return m[1].trim();
    }

    if (lastOpenedTicketNum) return lastOpenedTicketNum;
    return null;
  }

  function getCurrentTicketNumber() {
    if (reduxSelectedTicketNum) return reduxSelectedTicketNum;
    const domTkt = getVisibleDomHeaderTicketNumber();
    if (domTkt) return domTkt;
    if (lastOpenedTicketNum && (findChatInput() || isConversationBlockedByHSM())) {
      return lastOpenedTicketNum;
    }
    return null;
  }

  function extractSubmotivoFromText(rawText, explicitTicketNum = null) {
    if (!rawText) return null;

    const allSubmotivoMatches = [...rawText.matchAll(/submotivo\s*:\s*([^\r\n]+)/gi)];
    if (allSubmotivoMatches.length === 0) return null;

    const lastMatch = allSubmotivoMatches[allSubmotivoMatches.length - 1];
    const rawSubmotivoValue = (lastMatch[1] || '').trim();
    const normalizedValue = normalizeText(rawSubmotivoValue);

    const sotMatches = [...rawText.matchAll(/SOT\s*[:#-]?\s*(\d{5,12})/gi)];
    const sotNumber = sotMatches.length > 0 ? sotMatches[sotMatches.length - 1][1] : null;

    const ticketNum = explicitTicketNum || getCurrentTicketNumber();

    const techMatch = rawText.match(/t[eé]cnico\s+([A-ZÁÉÍÓÚÑ\s]{5,50}?)\s+del\s+departamento/i);
    const techName = techMatch ? techMatch[1].trim() : null;

    const signature = `${ticketNum || 'NOTKT'}_${sotNumber || 'NOSOT'}_${normalizedValue}`;

    const uniqueSubmotivos = new Set(allSubmotivoMatches.map(m => normalizeText(m[1])));
    const hasMultipleDifferentSubmotivos = uniqueSubmotivos.size > 1;

    if (!normalizedValue || normalizedValue === 'null' || normalizedValue === 'ninguno') {
      return {
        rule: null,
        rawSubmotivo: rawSubmotivoValue || 'null (vacío)',
        sot: sotNumber,
        ticketNum,
        techName,
        signature,
        casuistica: `El campo Submotivo vino vacío o "null"${sotNumber ? ' en la SOT ' + sotNumber : ''}.`
      };
    }

    let matchedRules = [];
    for (const rule of SERVICE_REASON_RULES) {
      if (rule.keywords.some(kw => normalizedValue.includes(normalizeText(kw)))) {
        matchedRules.push(rule);
      }
    }

    if (hasMultipleDifferentSubmotivos) {
      return {
        rule: matchedRules[0] || null,
        rawSubmotivo: rawSubmotivoValue,
        sot: sotNumber,
        ticketNum,
        techName,
        signature,
        casuistica: `El técnico envió ${uniqueSubmotivos.size} plantillas con submotivos distintos (${Array.from(uniqueSubmotivos).join(' / ')}). Confirma cuál responder.`
      };
    }

    if (matchedRules.length === 0) {
      return {
        rule: null,
        rawSubmotivo: rawSubmotivoValue,
        sot: sotNumber,
        ticketNum,
        techName,
        signature,
        casuistica: `Submotivo no reconocido en las 6 reglas: "${rawSubmotivoValue}".`
      };
    }

    return {
      rule: matchedRules[0],
      rawSubmotivo: rawSubmotivoValue,
      sot: sotNumber,
      ticketNum,
      techName,
      signature,
      casuistica: null
    };
  }

  function scanScreenForSubmotivo(extraCollectedText = '', explicitTicketNum = null, forceApiOnly = false) {
    const apiText = getApiCollectedTextForTicket(explicitTicketNum);
    let combinedChatText = (apiText ? apiText + '\n' : '') + (extraCollectedText || '');

    // Solo inspeccionamos el DOM si NO estamos en modo API puro y el ticket coincide con el encabezado visible
    const visibleDomTkt = getVisibleDomHeaderTicketNumber();
    const shouldInspectDom =
      !forceApiOnly &&
      (!explicitTicketNum || (visibleDomTkt && String(explicitTicketNum).trim() === String(visibleDomTkt).trim()));

    if (shouldInspectDom) {
      const { minLeft, maxRight } = getChatColumnBounds();
      const candidateNodes = document.querySelectorAll(
        '[class*="message"], [class*="bubble"], [class*="chat"], p, div, span'
      );

      for (const node of candidateNodes) {
        if (isElementInOurOverlay(node)) continue;
        if (node.offsetParent === null) continue;
        const r = node.getBoundingClientRect();
        if (r.left < minLeft - 30 || r.left > maxRight) continue;
        const text = node.innerText || '';
        if (/submotivo\s*:/i.test(text)) {
          combinedChatText += '\n' + text;
        }
      }
    }

    if (combinedChatText) {
      return extractSubmotivoFromText(combinedChatText, explicitTicketNum);
    }

    return null;
  }

  // ==========================================
  // COMPROBAR SI EL CHAT YA TIENE SALUDO O 2° RESPUESTA
  // ==========================================
  function getCentralChatBubbleNodes() {
    const { minLeft, maxRight } = getChatColumnBounds();
    const candidates = Array.from(document.querySelectorAll(
      '[class*="message"], [class*="bubble"], [class*="chat-item"], div[class*="msg"], p, span'
    ));

    const filtered = candidates.filter(el => {
      if (isElementInOurOverlay(el)) return false;
      if (el.offsetParent === null) return false;
      if (el.children.length > 5) return false;
      const r = el.getBoundingClientRect();
      return r.left >= minLeft - 20 && r.right <= maxRight + 20 && r.top > 90;
    });

    // Cortar solo desde la última burbuja con "Submotivo:" hacia abajo (evita leer tickets antiguos del mismo técnico)
    let lastSubIdx = -1;
    for (let i = filtered.length - 1; i >= 0; i--) {
      const txt = filtered[i].innerText || '';
      if (/submotivo\s*:/i.test(txt)) {
        lastSubIdx = i;
        break;
      }
    }
    return lastSubIdx >= 0 ? filtered.slice(lastSubIdx) : filtered;
  }

  function doesInteractionsListAlreadyContainMessage(interactions, targetText) {
    if (!targetText || !Array.isArray(interactions) || interactions.length === 0) return false;
    const normTarget = normalizeText(targetText).replace(/\b\d{1,2}:\d{2}\b/g, '').trim();
    if (!normTarget) return false;

    const currentSlice = getCurrentTicketInteractionsSlice(interactions);

    for (const item of currentSlice) {
      if (!item || String(item.interactiontype || '').toUpperCase() === 'LOG') continue;
      const rawTxt = getInteractionRawText(item);
      const normItem = normalizeText(rawTxt).replace(/\b\d{1,2}:\d{2}\b/g, '').trim();
      if (!normItem) continue;
      if (normItem === normTarget || normItem.includes(normTarget)) {
        if (normTarget.length <= 15) {
          if (isHumanAdvisorInteraction(item)) return true;
        } else {
          return true;
        }
      }
    }
    return false;
  }

  function doesDomChatContainMessage(targetText) {
    if (!targetText) return false;
    const normTarget = normalizeText(targetText).replace(/\b\d{1,2}:\d{2}\b/g, '').trim();
    if (!normTarget) return false;
    const bubbles = getCentralChatBubbleNodes();
    for (const msg of bubbles) {
      const normBubble = normalizeText(msg.innerText || '').replace(/\b\d{1,2}:\d{2}\b/g, '').trim();
      if (normBubble && (normBubble === normTarget || normBubble.includes(normTarget))) {
        return true;
      }
    }
    return false;
  }

  function doesInteractionsListHaveGreeting(interactions) {
    if (!Array.isArray(interactions) || interactions.length === 0) return false;
    const currentSlice = getCurrentTicketInteractionsSlice(interactions);

    for (const item of currentSlice) {
      if (!item || String(item.interactiontype || '').toUpperCase() === 'LOG') continue;
      const iText = normalizeText(getInteractionRawText(item));
      if (
        iText.includes("hola tecnico") ||
        iText.includes("procederemos con la atencion") ||
        (iText.includes("hola") && iText.includes("procederemos"))
      ) {
        return true;
      }
    }
    return false;
  }

  function doesInteractionsListHaveSecondQuestion(interactions) {
    if (!Array.isArray(interactions) || interactions.length === 0) return false;
    const currentSlice = getCurrentTicketInteractionsSlice(interactions);
    const secondStepPhrases = [
      "enviar error de toa",
      "enviar captura de reenvio desde su toa",
      "enviar captura de imagen de fat/tap y cintillos",
      "enviar captura de imagen de fat/tap",
      "enviar cintillos",
      "enviar imagen del repetidor",
      "enviar motivo de sot de manto",
      "enviar evidencias porfavor",
      "enviar repetidor a activar",
      "cual es el motivo de la sot de manto",
      "enviar evidencias y motivo de la derivacion"
    ];

    for (const item of currentSlice) {
      if (!item || String(item.interactiontype || '').toUpperCase() === 'LOG') continue;
      const text = normalizeText(getInteractionRawText(item));
      if (secondStepPhrases.some(phrase => text.includes(phrase))) {
        return true;
      }
    }

    let hasAdvisorGreeting = false;
    let hasAdvisorClosingReply = false;

    for (const item of currentSlice) {
      if (!item || String(item.interactiontype || '').toUpperCase() === 'LOG') continue;
      if (!isHumanAdvisorInteraction(item)) continue;
      const rawTxt = getInteractionRawText(item).trim();
      if (!rawTxt || /^https?:\/\//i.test(rawTxt)) continue;

      const text = normalizeText(rawTxt);
      const textNoTime = text.replace(/\b\d{1,2}:\d{2}\b/g, '').trim();

      if (secondStepPhrases.some(phrase => text.includes(phrase))) {
        return true;
      }
      if (text.includes("hola tecnico") || text.includes("procederemos con la atencion")) {
        hasAdvisorGreeting = true;
      }
      if (textNoTime === "un momento" || textNoTime === "se revisa") {
        hasAdvisorClosingReply = true;
      }
    }

    return hasAdvisorGreeting && hasAdvisorClosingReply;
  }

  function doesCurrentChatAlreadyHaveGreeting() {
    const currentTkt = getCurrentTicketNumber();
    const meta = getActiveTicketMeta(currentTkt);
    const convId = meta?.conversationid || lastOpenedConvId || null;

    if (wasTicketAlreadyGreeted(null, currentTkt, convId)) {
      return true;
    }

    if (convId && apiInteractionsByConvId.has(Number(convId))) {
      const interactions = apiInteractionsByConvId.get(Number(convId)) || [];
      if (doesInteractionsListHaveGreeting(interactions)) {
        markTicketAsGreeted(null, currentTkt, convId);
        return true;
      }
    }

    const bubbles = getCentralChatBubbleNodes();
    for (const msg of bubbles) {
      const text = normalizeText(msg.innerText || '');
      if (text.includes("hola tecnico") || text.includes("procederemos con la atencion")) {
        markTicketAsGreeted(null, currentTkt, convId);
        return true;
      }
    }
    return false;
  }

  function doesCurrentChatAlreadyHaveSecondQuestion() {
    const currentTkt = getCurrentTicketNumber();
    const meta = getActiveTicketMeta(currentTkt);
    if (meta && meta.conversationid && apiInteractionsByConvId.has(Number(meta.conversationid))) {
      const interactions = apiInteractionsByConvId.get(Number(meta.conversationid)) || [];
      if (doesInteractionsListHaveSecondQuestion(interactions)) {
        return true;
      }
    }

    const bubbles = getCentralChatBubbleNodes();

    const secondStepPhrases = [
      "enviar error de toa",
      "enviar captura de reenvio desde su toa",
      "enviar captura de imagen de fat/tap y cintillos",
      "enviar captura de imagen de fat/tap",
      "enviar cintillos",
      "enviar imagen del repetidor",
      "enviar motivo de sot de manto",
      "enviar evidencias porfavor",
      "enviar repetidor a activar",
      "cual es el motivo de la sot de manto",
      "enviar evidencias y motivo de la derivacion"
    ];

    let hasGreeting = false;
    let hasShortClosingReply = false;

    for (const msg of bubbles) {
      const text = normalizeText(msg.innerText || '');
      if (secondStepPhrases.some(phrase => text.includes(phrase))) {
        return true;
      }
      if (text.includes("hola tecnico, procederemos con la atencion") || text.includes("procederemos con la atencion")) {
        hasGreeting = true;
      }
      const textNoTime = text.replace(/\b\d{1,2}:\d{2}\b/g, '').trim();
      if (textNoTime === "un momento" || textNoTime === "se revisa") {
        hasShortClosingReply = true;
      }
    }

    return hasGreeting && hasShortClosingReply;
  }

  // ==========================================
  // SISTEMA DE PREGUNTA / CONFIRMACIÓN EN CASUÍSTICAS
  // ==========================================
  function askAgentConfirmation(questionText, onConfirm, onSkip = null) {
    isPausedForQuestion = true;
    const modal = document.getElementById('lc-casuistica-modal');
    const msgEl = document.getElementById('lc-casuistica-text');
    const btnConfirm = document.getElementById('lc-casuistica-confirm');
    const btnCancel = document.getElementById('lc-casuistica-cancel');

    if (!modal || !msgEl) return;

    msgEl.innerText = questionText;
    modal.style.display = 'block';

    if (onConfirm) {
      btnConfirm.style.display = 'inline-block';
      btnConfirm.onclick = () => {
        modal.style.display = 'none';
        isPausedForQuestion = false;
        onConfirm();
      };
    } else {
      btnConfirm.style.display = 'none';
    }

    btnCancel.onclick = () => {
      modal.style.display = 'none';
      isPausedForQuestion = false;
      if (onSkip) onSkip();
    };
  }

  // ==============================================================
  // DETECCIÓN Y APERTURA AUTOMÁTICA DE TICKETS EN "Asignados(N)"
  // ==============================================================

  // ==========================================================================
  // BLOQUE 10: FLUJO DE ATENCIÓN EN 2° PLANO POR API (SALUDO 0s + 5s)
  // Permite atender tickets en segundo plano sin cambiar de chat ni scrollear
  // ==========================================================================
  async function processTicketInBackgroundViaApi(ticketMeta) {
    if (!ticketMeta || !ticketMeta.conversationid || !ticketMeta.ticketnum || isDisabledInThisTab) return false;

    const tNum = String(ticketMeta.ticketnum).trim();
    const convId = Number(ticketMeta.conversationid);
    if (!tNum || !convId) return false;

    if (backgroundTicketsInProgress.has(tNum) || backgroundConvsInProgress.has(convId)) return false;
    if (wasTicketAlreadyAnsweredInStorage(null, tNum, null, convId).answered) return false;

    backgroundTicketsInProgress.add(tNum);
    backgroundConvsInProgress.add(convId);
    const badge = document.getElementById('lc-scanner-status');

    const buildDirectApiText = (fetchRes) => {
      let txt = '';
      const latestMeta = apiTicketsByTicketNum.get(tNum) || ticketMeta;
      if (latestMeta && latestMeta.lastmessage && /submotivo\s*:/i.test(String(latestMeta.lastmessage))) {
        txt += '\n' + String(latestMeta.lastmessage);
      }
      const p =
        fetchRes?.person ||
        apiPersonByTicketNum.get(tNum) ||
        apiPersonByConvId.get(convId) ||
        null;
      if (p) {
        txt += extractTextFromPersonContext(p, tNum, convId);
      }
      if (Array.isArray(fetchRes?.interactions) && fetchRes.interactions.length > 0) {
        const currentSlice = getCurrentTicketInteractionsSlice(fetchRes.interactions);
        for (const item of currentSlice) {
          if (!item) continue;
          const iType = String(item.interactiontype || item.typemessage || '').toLowerCase();
          if (iType === 'log') continue;
          const iTxt = getInteractionRawText(item);
          if (!iTxt) continue;
          const isBotUser = String(item.usertype || '').toUpperCase() === 'BOT' || Number(item.userid) === 2;
          if (iType === 'text' && (!isBotUser || /submotivo\s*:/i.test(iTxt) || /sot\s*[:#-]/i.test(iTxt))) {
            txt += '\n' + iTxt;
          }
        }
      }
      return txt;
    };

    try {
      // Notificar en Windows al instante sin necesidad de entrar al ticket (1 sola vez por ticket)
      notifyNewTicketOnce(tNum, ticketMeta.displayname || '');

      // 1. Verificación rápida preliminar en metadatos y estado del ticket
      // IMPORTANTE: No usar ticketMeta.isAnswered ni ticketMeta.lastreplyuser porque en la plataforma
      // el Bot (userid=2, usertype='agent') los llena antes de transferir el ticket al asesor.
      const normLastMsg = normalizeText(ticketMeta.lastmessage || '');
      const hasGreetingInLastMsg =
        normLastMsg.includes('hola tecnico') ||
        normLastMsg.includes('procederemos con la atencion');

      let alreadyGreeted =
        wasTicketAlreadyGreeted(null, tNum, convId) ||
        hasGreetingInLastMsg;

      // 2. Consultar historial e información del ticket en 2° plano vía API (/api/main/multi)
      let initFetch = await fetchConversationDetailsViaBridge(convId, ticketMeta.personid, tNum);
      for (
        let histRetry = 0;
        histRetry < 2 && (!Array.isArray(initFetch?.interactions) || initFetch.interactions.length === 0);
        histRetry++
      ) {
        await sleep(500);
        initFetch = await fetchConversationDetailsViaBridge(convId, ticketMeta.personid, tNum);
      }

      if (
        doesInteractionsListHaveGreeting(initFetch?.interactions) ||
        doesInteractionsListAlreadyContainMessage(initFetch?.interactions, INITIAL_CONTACT_TEXT) ||
        (getVisibleDomHeaderTicketNumber() === tNum && (doesCurrentChatAlreadyHaveGreeting() || doesDomChatContainMessage(INITIAL_CONTACT_TEXT)))
      ) {
        alreadyGreeted = true;
        markTicketAsGreeted(null, tNum, convId);
      }

      // Si ya tiene tanto el saludo como la segunda respuesta en el historial del ticket actual:
      if (
        alreadyGreeted &&
        (doesInteractionsListHaveSecondQuestion(initFetch?.interactions) ||
          (getVisibleDomHeaderTicketNumber() === tNum && doesCurrentChatAlreadyHaveSecondQuestion()))
      ) {
        const dInit = scanScreenForSubmotivo(buildDirectApiText(initFetch), tNum, true);
        markTicketAsAnswered(dInit?.sot || null, tNum, dInit?.signature || null, convId);
        markTicketAsGreeted(null, tNum, convId);
        if (badge) {
          badge.innerText = `Ticket #${tNum}: Ya atendido previamente (reasignado)`;
        }
        return true;
      }

      const dPre = scanScreenForSubmotivo(buildDirectApiText(initFetch), tNum, true);
      if (dPre && dPre.sot) {
        if (wasTicketAlreadyGreeted(dPre.sot, tNum, convId)) {
          alreadyGreeted = true;
          markTicketAsGreeted(dPre.sot, tNum, convId);
        }
        if (alreadyGreeted && wasTicketAlreadyAnsweredInStorage(dPre.sot, tNum, dPre.signature, convId).answered) {
          return true;
        }
      }
      if (dPre && skippedTickets.has(dPre.signature)) {
        return false;
      }

      // 3. PRIMORDIAL: Enviar 1° Saludo ("Hola Técnico, Procederemos con la atención") SÍ O SÍ primero
      let greetedNow = false;
      if (!alreadyGreeted && !isGreetingPaused) {
        if (badge) {
          badge.innerText = `[2° Plano] Ticket #${tNum}: Enviando 1° Saludo...`;
        }
        const freshestMeta1 = apiTicketsByTicketNum.get(tNum) || ticketMeta;
        let sent1 = await sendMessageViaApi(INITIAL_CONTACT_TEXT, freshestMeta1, true);
        if (!sent1) {
          await sleep(600);
          sent1 = await sendMessageViaApi(INITIAL_CONTACT_TEXT, apiTicketsByTicketNum.get(tNum) || ticketMeta, true);
        }
        if (!sent1 && getVisibleDomHeaderTicketNumber() === tNum) {
          sent1 = await pasteAndSendSingleMessage(INITIAL_CONTACT_TEXT, null, false);
        }
        if (sent1) {
          clearWaitingTimerOnTicketDom(tNum);
          markTicketAsGreeted(dPre?.sot || null, tNum, convId);
          greetedTimestampByTicket.set(tNum, Date.now());
          greetedNow = true;
          showToast(`Ticket #${tNum}: 1° Saludo enviado en 2° plano (esperando 5s...)`, "info");
        } else {
          return false;
        }
      } else if (alreadyGreeted) {
        markTicketAsGreeted(dPre?.sot || null, tNum, convId);
      }

      // PASO 2 (5s): Esperar los 5 segundos desde el envío del saludo
      let waitMs = FOLLOW_UP_INTERVAL_MS;
      if (!greetedNow) {
        const greetedAt = greetedTimestampByTicket.get(tNum);
        if (greetedAt) {
          waitMs = Math.max(600, FOLLOW_UP_INTERVAL_MS - (Date.now() - greetedAt));
        } else {
          waitMs = 1200;
        }
      }

      if (badge) {
        badge.innerText = `Ticket #${tNum}: Esperando ${Math.ceil(waitMs / 1000)}s por fotos/cintillos...`;
      }
      await sleep(waitMs);

      if (isDisabledInThisTab || !isScanningQueue) return false;

      // PASO 3: Re-consultar mensajes/adjuntos del ticket vía API tras los 5 segundos (con hasta 3 reintentos automáticos)
      let secondFetch = await fetchConversationDetailsViaBridge(convId, ticketMeta.personid, tNum);
      if (
        doesInteractionsListHaveSecondQuestion(secondFetch.interactions) ||
        (getVisibleDomHeaderTicketNumber() === tNum && doesCurrentChatAlreadyHaveSecondQuestion())
      ) {
        const dDone = scanScreenForSubmotivo(buildDirectApiText(secondFetch), tNum, true);
        markTicketAsAnswered(dDone?.sot || null, tNum, dDone?.signature || null, convId);
        return true;
      }

      let detected = scanScreenForSubmotivo(buildDirectApiText(secondFetch), tNum, true) || dPre;
      for (let retry = 0; retry < 3 && (!detected || !detected.rule); retry++) {
        await sleep(1200);
        if (isDisabledInThisTab || !isScanningQueue) return false;
        secondFetch = await fetchConversationDetailsViaBridge(convId, ticketMeta.personid, tNum);
        const isVisibleOnScreen = getVisibleDomHeaderTicketNumber() === tNum;
        detected = scanScreenForSubmotivo(buildDirectApiText(secondFetch), tNum, !isVisibleOnScreen) || dPre;
      }

      if (!detected || !detected.rule) {
        if (badge) {
          badge.innerText = `Ticket #${tNum}: Sin Submotivo reconocido (${detected?.rawSubmotivo || 'reintentando...'})`;
        }
        return false;
      }

      markTicketAsGreeted(detected.sot, tNum, convId);

      if (wasTicketAlreadyAnsweredInStorage(detected.sot, tNum, detected.signature, convId).answered) {
        return true;
      }

      // Analizar fotos (TOA vs equipo), videos, cintillos y texto directamente desde la API del ticket actual
      const isTicketVisibleInCenter = getVisibleDomHeaderTicketNumber() === tNum;
      const finalStats = await analyzeFullTicketContext(
        detected,
        buildDirectApiText(secondFetch),
        tNum,
        secondFetch.interactions,
        !isTicketVisibleInCenter
      );
      const secondMessageText = resolveSecondMessage(detected.rule, finalStats);
      if (!secondMessageText) return false;

      // Verificar explícitamente que este mismo 2° mensaje no esté ya en el historial del ticket (ej. reasignado)
      if (
        doesInteractionsListHaveSecondQuestion(secondFetch.interactions) ||
        doesInteractionsListAlreadyContainMessage(secondFetch.interactions, secondMessageText) ||
        (isTicketVisibleInCenter && (doesCurrentChatAlreadyHaveSecondQuestion() || doesDomChatContainMessage(secondMessageText)))
      ) {
        markTicketAsAnswered(detected.sot, tNum, detected.signature, convId);
        if (badge) {
          badge.innerText = `Ticket #${tNum}: Respuesta "${secondMessageText}" ya presente (sin repetir)`;
        }
        return true;
      }

      if (badge) {
        badge.innerText = `Ticket #${tNum}: Enviando 2° "${secondMessageText}"...`;
      }

      // Enviar 2° mensaje 100% por API en 2° plano (page-bridge garantiza idempotencia por convId)
      const latestMeta = apiTicketsByTicketNum.get(tNum) || ticketMeta;
      let sent2 = await sendMessageViaApi(secondMessageText, latestMeta, true, false);
      if (!sent2) {
        await sleep(900);
        sent2 = await sendMessageViaApi(secondMessageText, latestMeta, true, false);
      }
      if (!sent2 && getVisibleDomHeaderTicketNumber() === tNum) {
        sent2 = await pasteAndSendSingleMessage(secondMessageText, null, false);
      }

      if (sent2) {
        clearWaitingTimerOnTicketDom(tNum);
        markTicketAsAnswered(detected.sot, tNum, detected.signature, convId);
        if (badge) {
          badge.innerText = `Ticket #${tNum} (${detected.rule.name}): "${secondMessageText}" enviado sin cambiar de chat`;
        }
        showToast(`Ticket #${tNum}: "${secondMessageText}" enviado en 2° plano`, "success");
        return true;
      }

      return false;
    } finally {
      backgroundTicketsInProgress.delete(tNum);
      backgroundConvsInProgress.delete(convId);
    }
  }

  function startInstantInboxArrivalWatcher() {
    if (inboxArrivalObserver) inboxArrivalObserver.disconnect();

    let arrivalDebounce = null;
    inboxArrivalObserver = new MutationObserver(() => {
      if (!isScanningQueue || isPausedForQuestion || isDisabledInThisTab) return;

      const asigInfo = getAsignadosColumnInfo();
      if (asigInfo && asigInfo.assignedCount > 0) {
        clearTimeout(arrivalDebounce);
        arrivalDebounce = setTimeout(() => {
          if (isScanningQueue && !isStepInProgress && !isDisabledInThisTab) {
            clearTimeout(scannerLoopTimeout);
            runNextScannerStep();
          }
        }, 300);
      }
    });

    inboxArrivalObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ==========================================================================
  // BLOQUE 11: ESCÁNER AUTOMÁTICO DE COLA Y OBSERVADORES DE BANDEJA
  // ==========================================================================
  function updateCubeStatusUI() {
    const cubeDot = document.getElementById('lc-cube-dot');
    if (cubeDot) {
      cubeDot.className = `lc-cube-dot ${isDisabledInThisTab ? 'disabled' : isScanningQueue ? 'active' : 'paused'}`;
    }
  }

  function updateDisableTabUI() {
    const btn = document.getElementById('lc-btn-disable-tab');
    if (btn) {
      btn.textContent = isDisabledInThisTab ? 'No activo' : 'Activo';
      btn.classList.toggle('is-off', isDisabledInThisTab);
      btn.setAttribute('aria-pressed', String(isDisabledInThisTab));
    }
    updateCubeStatusUI();
  }

  function updateGreetingPauseUI() {
    const button = document.getElementById('lc-btn-greeting-pause');
    if (!button) return;
    button.textContent = isGreetingPaused ? '▶' : '⏸';
    button.setAttribute('aria-pressed', String(isGreetingPaused));
    button.setAttribute('aria-label', isGreetingPaused ? 'Reanudar saludo automático' : 'Pausar saludo automático');
    button.title = isGreetingPaused ? 'Reanudar saludo automático' : 'Pausar saludo automático';
  }

  function pauseScanner() {
    isScanningQueue = false;
    isPausedForQuestion = false;
    isStepInProgress = false;
    clearTimeout(scannerLoopTimeout);
    if (inboxArrivalObserver) inboxArrivalObserver.disconnect();
    const badge = document.getElementById('lc-scanner-status');
    if (badge) {
      badge.innerText = "En pausa";
    }
    updateCubeStatusUI();
  }

  function stopScannerIfRunning() {
    if (isScanningQueue) pauseScanner();
  }

  function toggleScanner() {
    if (isDisabledInThisTab) return;
    isScanningQueue = !isScanningQueue;
    isPausedForQuestion = false;
    isStepInProgress = false;
    const badge = document.getElementById('lc-scanner-status');

    if (isScanningQueue) {
      if (badge) {
        badge.innerText = "Vigilando";
      }
      showToast("Vigilando", "info");
      updateCubeStatusUI();
      startInstantInboxArrivalWatcher();
      runNextScannerStep();
    } else {
      pauseScanner();
      showToast("Auto-Atención en pausa", "warning");
    }
  }

  async function runNextScannerStep() {
    if (!isScanningQueue || isPausedForQuestion || isDisabledInThisTab || isStepInProgress) return;

    isStepInProgress = true;
    const badge = document.getElementById('lc-scanner-status');

    try {
      // 1. Consultar la lista actualizada de tickets en "Asignados" vía API en 2° plano (sin hacer clic en la UI)
      await pollAssignedTicketsViaBridge();

      // 2. Lanzar atención en 2° plano para todos los tickets ASIGNADO pendientes
      const pendingAssigned = [];
      for (const t of apiTicketsByTicketNum.values()) {
        if (!t || !t.ticketnum || t.status !== 'ASIGNADO') continue;
        const tNum = String(t.ticketnum).trim();
        const cId = Number(t.conversationid || 0);
        if (backgroundTicketsInProgress.has(tNum) || (cId && backgroundConvsInProgress.has(cId))) continue;

        if (wasTicketAlreadyAnsweredInStorage(null, tNum, null, t.conversationid).answered) continue;
        pendingAssigned.push(t);
      }

      if (pendingAssigned.length > 0) {
        for (const ticketMeta of pendingAssigned) {
          processTicketInBackgroundViaApi(ticketMeta);
        }
      } else if (isAnyTicketCurrentlyOpenInCenter() && !isSendingLock) {
        // Si el ticket actualmente abierto aún no fue atendido y no está en proceso en 2° plano
        const openTkt = getCurrentTicketNumber();
        const openMeta = getActiveTicketMeta(openTkt);
        if (openMeta && openMeta.conversationid && openMeta.ticketnum) {
          const openNum = String(openMeta.ticketnum).trim();
          const openConv = Number(openMeta.conversationid);
          const alreadyDoneForMode = wasTicketAlreadyAnsweredInStorage(null, openNum, null, openConv).answered;

          if (!alreadyDoneForMode && !backgroundTicketsInProgress.has(openNum) && !backgroundConvsInProgress.has(openConv)) {
            processTicketInBackgroundViaApi(openMeta);
          }
        }
      } else if (badge && backgroundTicketsInProgress.size === 0) {
        badge.innerText = "Vigilando";
      }
    } finally {
      isStepInProgress = false;
      if (isScanningQueue && !isDisabledInThisTab) {
        scannerLoopTimeout = setTimeout(runNextScannerStep, 2200);
      }
    }
  }


  function updateDetectedPreview(detected, contextStats = null) {
    if (isDisabledInThisTab) return;
    const previewEl = document.getElementById('lc-live-detected');
    if (!previewEl) return;

    document.querySelectorAll('.lc-submotivo-btn').forEach(b => b.classList.remove('highlighted'));

    if (isConversationBlockedByHSM()) {
      previewEl.innerHTML = `
        <div class="lc-detected-box unknown">
           <b>Bloqueado por HSM</b>
        </div>
      `;
      return;
    }

    const alreadyInDom = doesCurrentChatAlreadyHaveSecondQuestion();
    const alreadyInStorage = detected ? wasTicketAlreadyAnsweredInStorage(detected.sot, detected.ticketNum, detected.signature).answered : false;
    const isAlreadyAttended = alreadyInDom || alreadyInStorage;

    if (detected && isAlreadyAttended) {
      previewEl.innerHTML = `
        <div class="lc-detected-box attended">
           <b>Ya atendido</b> ${detected.sot ? `· SOT ${detected.sot}` : ''}
        </div>
      `;
      return;
    }

    if (detected && detected.casuistica) {
      previewEl.innerHTML = `
        <div class="lc-detected-box unknown">
           <b>Casuística:</b> ${detected.casuistica}
        </div>
      `;
      return;
    }

    if (detected && detected.rule) {
      const sotBadge = detected.sot ? ` | <b>SOT: ${detected.sot}</b>` : '';
      const secondMsg = resolveSecondMessage(detected.rule, contextStats);
      const contextSummaryHtml = buildContextSummaryHtml(detected.rule, contextStats);

      previewEl.innerHTML = `
        <div class="lc-detected-box found">
          <div> <b>${detected.rawSubmotivo}</b>${sotBadge}</div>
          ${contextSummaryHtml}
          <button id="lc-quick-send-detected" class="lc-quick-send-btn">
             Saludo ➔ 5s ➔ "${secondMsg}"
          </button>
        </div>
      `;
      const qBtn = document.getElementById('lc-quick-send-detected');
      if (qBtn) {
        qBtn.onclick = () => safeSendTwoStepSmartReply(detected.rule, detected, false);
      }

      const matchingBtn = document.querySelector(`.lc-submotivo-btn[data-id="${detected.rule.id}"]`);
      if (matchingBtn) matchingBtn.classList.add('highlighted');
    } else {
      previewEl.innerHTML = `
        <div class="lc-detected-box waiting">
           Abre un chat
        </div>
      `;
    }
  }

  function startManualTicketMonitor() {
    if (manualObserver) manualObserver.disconnect();
    if (isDisabledInThisTab) return;

    let debounceTimer = null;
    manualObserver = new MutationObserver(() => {
      if (isSendingLock || isDisabledInThisTab) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        if (isDisabledInThisTab || isSendingLock) return;
        const detected = scanScreenForSubmotivo();
        const contextStats = await analyzeFullTicketContext(detected);
        updateDetectedPreview(detected, contextStats);

        // Si la vigilancia está activa y hay un ticket abierto sin responder aún:
        if (isScanningQueue && !isPausedForQuestion) {
          const tNum = detected?.ticketNum ? String(detected.ticketNum).trim() : getCurrentTicketNumber();
          let openMeta = getActiveTicketMeta(tNum);
          if (!openMeta && tNum) {
            await pollAssignedTicketsViaBridge();
            openMeta = getActiveTicketMeta(tNum);
          }

          const convId = openMeta?.conversationid ? Number(openMeta.conversationid) : reduxSelectedConvId;

          // GUARDIA FUNDAMENTAL: Si el ticket abierto ya fue atendido o saludado previamente, salir de inmediato sin tocar el chat
          if (wasTicketAlreadyAnsweredInStorage(detected?.sot || null, tNum, detected?.signature || null, convId).answered) {
              return;
            }

          if (openMeta && openMeta.conversationid && openMeta.ticketnum) {
            const cleanTkt = String(openMeta.ticketnum).trim();
            const inBgProgress =
              backgroundTicketsInProgress.has(cleanTkt) ||
              (convId && backgroundConvsInProgress.has(convId));

            if (!inBgProgress) {
              if (detected && detected.rule && !detected.casuistica) {
                const alreadyInDom = doesCurrentChatAlreadyHaveSecondQuestion();
                const alreadyInStorage = wasTicketAlreadyAnsweredInStorage(detected.sot, cleanTkt, detected.signature, convId).answered;
                if (!alreadyInDom && !alreadyInStorage && !skippedTickets.has(detected.signature)) {
                  processTicketInBackgroundViaApi(openMeta);
                }
              }
            }
          } else if (tNum && !backgroundTicketsInProgress.has(tNum)) {
            // Respaldo seguro en DOM si la pestaña estaba abierta antes de cargar la extensión
            if (detected && detected.rule && !detected.casuistica) {
              const alreadyInDom = doesCurrentChatAlreadyHaveSecondQuestion();
              const alreadyInStorage = wasTicketAlreadyAnsweredInStorage(detected.sot, tNum, detected.signature, null).answered;
              if (!alreadyInDom && !alreadyInStorage && !skippedTickets.has(detected.signature)) {
                safeSendTwoStepSmartReply(detected.rule, detected, false, null, true);
              }
            }
          }
        }
      }, 650);
    });
    manualObserver.observe(document.body, { childList: true, subtree: true });
  }

  // ==========================================
  // EFECTO GENIE (minimizar y restaurar)
  // Recorta el widget con clip-path: la ventana se estrecha hacia la burbuja.
  // Limitación: el recorte no puede salir de la caja del widget.
  // ==========================================
  function genieFrames(w, h, neckX) {
    const N = 8, steps = 16, neck = 7;
    const frames = [];
    for (let f = 0; f <= steps; f++) {
      const s = f / steps;
      const pts = [];
      const edge = (side) => {
        for (let k = 0; k <= N; k++) {
          const v = k / N; // 0 arriba, 1 abajo
          // La parte de abajo se contrae primero y la de arriba al final: genera la curva.
          const lp = Math.min(1, Math.max(0, s * 1.6 - (1 - v) * 0.6));
          const e = lp * lp * (3 - 2 * lp);
          const baseX = side < 0 ? 0 : w;
          const x = baseX + (neckX + side * neck - baseX) * e;
          const y = v * h + (h - v * h) * e * 0.9;
          pts.push([x, y]);
        }
      };
      edge(-1);                       // lado izquierdo, de arriba abajo
      const keep = pts.length;
      edge(1);                        // lado derecho, de abajo arriba
      const rightPts = pts.splice(keep).reverse();
      const all = pts.concat(rightPts);
      const clip = `polygon(${all.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;
      const opacity = s < 0.7 ? 1 : Math.max(0, 1 - (s - 0.7) / 0.3);
      frames.push({ clipPath: clip, opacity });
    }
    return frames;
  }
  const genieReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Estilo del minimizado: 'deslizar' (por defecto: el widget sale por el borde del lado donde está) u otro alternativo.
  // Se cambia con localStorage.lucario_anim_style = genie | escala | resorte | circulo | giro3d | disolver | deslizar
  const ANIM_STYLES = ['genie', 'escala', 'resorte', 'circulo', 'giro3d', 'disolver', 'deslizar'];
  const animStyle = () => { const s = localStorage.getItem('lucario_anim_style'); return ANIM_STYLES.includes(s) ? s : 'deslizar'; };
  function animFrames(w, h, neckX, onRight) {
    const style = animStyle();
    if (style === 'genie') return genieFrames(w, h, neckX);
    const dx = neckX - w / 2, dy = h - 26 - h / 2;       // hacia la burbuja
    const toCube = `translate(${dx}px, ${dy}px)`;
    switch (style) {
      case 'escala': return [{ transform: 'none', opacity: 1 }, { transform: `${toCube} scale(.12)`, opacity: 0 }];
      case 'resorte': return [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.25 }, { transform: `${toCube} scale(.1)`, opacity: 0 }];
      case 'circulo': {
        const cx = (neckX / w * 100).toFixed(1), cy = ((h - 26) / h * 100).toFixed(1);
        return [{ clipPath: `circle(150% at ${cx}% ${cy}%)`, opacity: 1 }, { clipPath: `circle(0% at ${cx}% ${cy}%)`, opacity: 0 }];
      }
      case 'giro3d': return [{ transform: 'perspective(700px) rotateY(0deg)', opacity: 1 }, { transform: `perspective(700px) rotateY(${onRight ? 80 : -80}deg) ${toCube} scale(.3)`, opacity: 0 }];
      case 'disolver': return [{ filter: 'blur(0px)', opacity: 1, transform: 'none' }, { filter: 'blur(12px)', opacity: 0, transform: 'scale(.9)' }];
      default: return [{ transform: 'none', opacity: 1 }, { transform: `translateX(${onRight ? window.innerWidth : -window.innerWidth}px)`, opacity: 0 }]; // deslizar
    }
  }
  const animEasing = () => animStyle() === 'genie' ? 'linear' : 'cubic-bezier(0.32, 0.72, 0, 1)';

  // Mientras corre el efecto, el transform/clip-path del widget falsea su tamaño: no se limita su posición.
  let genieBusy = false;

  function genieMinimize(container) {
    if (!container || genieReduced() || container.classList.contains('lc-cube-mode')) return setMinimizedToCube(true);
    const r = container.getBoundingClientRect();
    const onRight = r.left + r.width / 2 > window.innerWidth / 2;
    genieBusy = true;
    const anim = container.animate(animFrames(r.width, r.height, onRight ? r.width - 26 : 26, onRight), { duration: 520, easing: animEasing(), fill: 'forwards' });
    // Cancelar antes de medir: transform/clip-path del efecto alterarían la posición del cubo.
    anim.onfinish = () => {
      anim.cancel();
      // Sin transición de ancho: si no, el widget se "encoge" corriendo hacia la derecha después del efecto.
      container.classList.add('lc-genie');
      setMinimizedToCube(true);
      // Tras medir, la burbuja se coloca ya en su sitio (misma fórmula que setMinimizedToCube): evita un cuadro en el lado izquierdo.
      container.dataset.anchor = 'bottom';
      container.style.top = 'auto';
      container.style.right = 'auto';
      container.style.left = `${onRight ? r.right - 52 : r.left}px`;
      container.style.bottom = `${window.innerHeight - r.bottom}px`;
      requestAnimationFrame(() => { cubeTransitioning = false; });
      // La burbuja aparece con un pequeño "pop"; hasta que termina no se limita su posición (el escalado falsea su tamaño).
      const pop = container.animate([{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
      const popDone = () => { genieBusy = false; container.classList.remove('lc-genie'); };
      pop.onfinish = popDone;
      pop.oncancel = popDone;
    };
    anim.oncancel = () => { genieBusy = false; };
  }

  function genieRestore(container) {
    if (!container || genieReduced() || !container.classList.contains('lc-cube-mode')) return setMinimizedToCube(false);
    const r0 = container.getBoundingClientRect();
    const onRight = r0.left + r0.width / 2 > window.innerWidth / 2;
    genieBusy = true;
    container.classList.add('lc-genie');   // sin transiciones CSS durante el efecto
    setMinimizedToCube(false);
    requestAnimationFrame(() => {
      // Primero se acomoda dentro de la pantalla con el tamaño real; después se anima.
      clampWidgetToViewport(container);
      const r1 = container.getBoundingClientRect();
      const frames = animFrames(r1.width, r1.height, onRight ? r1.width - 26 : 26, onRight).reverse();
      const anim = container.animate(frames, { duration: 520, easing: animEasing() });
      const done = () => { container.classList.remove('lc-genie'); genieBusy = false; clampWidgetToViewport(container); };
      anim.onfinish = done;
      anim.oncancel = done;
    });
  }

  // ==========================================
  // MINIMIZADO A "CUADRITO"
  // ==========================================
  function setMinimizedToCube(minimized) {
    isMinimizedToCube = Boolean(minimized);
    localStorage.setItem('lucario_minimized', isMinimizedToCube ? 'true' : 'false');

    const container = document.getElementById('lucario-container');
    if (!container) return;
    const before = container.getBoundingClientRect();

    if (isMinimizedToCube) {
      container.classList.add('lc-cube-mode');
    } else {
      container.classList.remove('lc-cube-mode');
    }
    // La anchura cambia al minimizar/restaurar: volver a limitar posición.
    requestAnimationFrame(() => {
      if (isMinimizedToCube && before.width) {
        // El cubo queda en el mismo lado y altura donde estaba el widget.
        const onRight = before.left + before.width / 2 > window.innerWidth / 2;
        container.dataset.anchor = 'bottom';
        container.style.top = 'auto';
        container.style.right = 'auto';
        container.style.left = `${onRight ? before.right - 52 : before.left}px`;
        container.style.bottom = `${window.innerHeight - before.bottom}px`;
        cubeTransitioning = before.width > 60; // solo hay transición si venía del widget abierto
        return;
      }
      cubeTransitioning = false;
      clampWidgetToViewport(container);
    });
    updateCubeStatusUI();
  }

  // ==========================================================================
  // BLOQUE 12: INTERFAZ GRÁFICA DE USUARIO (PANEL LUCARIO, MINI-CUBO & POPUP)
  // ==========================================================================
  function setTabDisabledState(disabled) {
    isDisabledInThisTab = disabled;
    sessionStorage.setItem('lucario_tab_disabled', disabled ? 'true' : 'false');

    const mainWidget = document.getElementById('lucario-container');

    if (disabled) {
      lcStopOcr();
      stopScannerIfRunning();
      if (manualObserver) manualObserver.disconnect();
      updateDisableTabUI();
      showToast("No activo en esta pestaña", "warning");
    } else {
      if (mainWidget) mainWidget.style.display = 'block';
      startManualTicketMonitor();
      if (!isScanningQueue) {
        toggleScanner();
      }
      updateDisableTabUI();
      showToast("Activo en esta pestaña (Auto-atención 2° plano activa)", "success");
    }
  }

  // Escuchar mensajes desde el Popup de la extensión (Activo / No activo)
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message) return;
      if (message.type === 'GET_TAB_STATUS') {
        sendResponse({
          active: !isDisabledInThisTab,
          scanning: isScanningQueue,
          minimized: isMinimizedToCube
        });
        return true;
      }
      if (message.type === 'SET_TAB_STATUS') {
        const shouldBeActive = Boolean(message.active);
        setTabDisabledState(!shouldBeActive);
        sendResponse({
          active: !isDisabledInThisTab,
          scanning: isScanningQueue,
          minimized: isMinimizedToCube
        });
        return true;
      }
    });
  }

  // Mantiene el panel completo dentro de la ventana, incluso cuando crece,
  // se minimiza, cambia el tamaño de la ventana o se desplaza con el mouse.
  const LC_VIEWPORT_MARGIN = 8;
  function clampWidgetToViewport(widgetEl) {
    if (!widgetEl || widgetEl.style.display === 'none') return;
    const margin = LC_VIEWPORT_MARGIN;
    const viewportW = Math.max(1, window.innerWidth);
    const viewportH = Math.max(1, window.innerHeight);
    // Medidas de layout (sin transform): el hover o un efecto en curso no deben desplazar el widget.
    const rect = {
      left: widgetEl.offsetLeft, top: widgetEl.offsetTop,
      width: widgetEl.offsetWidth, height: widgetEl.offsetHeight,
      right: widgetEl.offsetLeft + widgetEl.offsetWidth, bottom: widgetEl.offsetTop + widgetEl.offsetHeight
    };
    // En monitores estrechos, el CSS reduce el ancho del widget.
    const width = Math.min(rect.width, viewportW - Math.min(margin * 2, viewportW));
    const height = Math.min(rect.height, viewportH - Math.min(margin * 2, viewportH));
    const left = Math.max(margin, Math.min(viewportW - width - margin, rect.left));
    widgetEl.style.right = 'auto';
    widgetEl.style.left = `${left}px`;
    if (widgetEl.dataset.anchor === 'top') {
      // Esquina superior: el widget crece hacia abajo.
      const top = Math.max(margin, Math.min(viewportH - height - margin, rect.top));
      widgetEl.style.bottom = 'auto';
      widgetEl.style.top = `${top}px`;
      widgetEl.style.setProperty('--lc-safe-bottom', `${margin}px`);
      return;
    }
    const bottom = Math.max(margin, Math.min(viewportH - height - margin, viewportH - rect.bottom));
    widgetEl.style.top = 'auto';
    widgetEl.style.bottom = `${bottom}px`;
    widgetEl.style.setProperty('--lc-safe-bottom', `${bottom}px`);
  }

  // Solo dos esquinas válidas: abajo-izquierda y abajo-derecha.
  function snapWidgetToCorner(widgetEl) {
    if (!widgetEl || widgetEl.style.display === 'none') return;
    const margin = LC_VIEWPORT_MARGIN;
    const rect = widgetEl.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    const cx = rect.left + w / 2, cy = rect.top + h / 2;
    const rightX = Math.max(margin, window.innerWidth - w - margin);
    const corners = [
      { left: margin, top: null, bottom: margin, anchor: 'bottom' },        // abajo izquierda
      { left: rightX, top: null, bottom: margin, anchor: 'bottom' },        // abajo derecha
    ];
    const dist = c => {
      const px = c.left + w / 2;
      const py = c.anchor === 'top' ? c.top + h / 2 : window.innerHeight - c.bottom - h / 2;
      return Math.hypot(cx - px, cy - py);
    };
    const best = corners.reduce((a, c) => (dist(c) < dist(a) ? c : a));
    widgetEl.dataset.anchor = best.anchor;
    widgetEl.style.right = 'auto';
    widgetEl.style.left = `${best.left}px`;
    if (best.anchor === 'top') {
      widgetEl.style.bottom = 'auto';
      widgetEl.style.top = `${best.top}px`;
      widgetEl.style.setProperty('--lc-safe-bottom', `${margin}px`);
    } else {
      widgetEl.style.top = 'auto';
      widgetEl.style.bottom = `${best.bottom}px`;
      widgetEl.style.setProperty('--lc-safe-bottom', `${best.bottom}px`);
    }
  }

  function makeWidgetDraggable(widgetEl, handleEl, onClickWithoutDrag = null) {
    let dragging = false, moved = false;
    let startX = 0, startY = 0, startLeft = 0, startTop = 0;
    handleEl.addEventListener('mousedown', (event) => {
      if (event.button !== 0 || event.target.closest('button, input, select, textarea, a')) return;
      clampWidgetToViewport(widgetEl);
      const rect = widgetEl.getBoundingClientRect();
      dragging = true; moved = false;
      startX = event.clientX; startY = event.clientY;
      startLeft = rect.left; startTop = rect.top;
      widgetEl.style.transition = 'none';
      event.preventDefault();
    });
    document.addEventListener('mousemove', (event) => {
      if (!dragging) return;
      const dx = event.clientX - startX, dy = event.clientY - startY;
      if (Math.hypot(dx, dy) > 4) moved = true;
      const width = widgetEl.getBoundingClientRect().width;
      const height = widgetEl.getBoundingClientRect().height;
      const margin = LC_VIEWPORT_MARGIN;
      const left = Math.max(margin, Math.min(window.innerWidth - width - margin, startLeft + dx));
      const top = Math.max(margin, Math.min(window.innerHeight - height - margin, startTop + dy));
      const bottom = window.innerHeight - top - height;
      widgetEl.dataset.anchor = 'bottom';
      widgetEl.style.top = 'auto';
      widgetEl.style.left = `${left}px`;
      widgetEl.style.bottom = `${bottom}px`;
      widgetEl.style.setProperty('--lc-safe-bottom', `${bottom}px`);
    });
    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      if (moved) snapWidgetToCorner(widgetEl);
      else clampWidgetToViewport(widgetEl);
      widgetEl.style.transition = 'width 0.18s ease, height 0.18s ease, box-shadow 0.2s ease';
      if (!moved && typeof onClickWithoutDrag === 'function') onClickWithoutDrag();
    });
  }

  // ==========================================
  // INTERFAZ DE USUARIO (WIDGET + CUADRITO MINIMIZADO + PASTILLA APAGADA)
  // ==========================================
  // ==========================================================================
  // BLOQUE LUCARIO - EXP: FORMULARIO DE CIERRE POR CHAT + CIERRE AUTOMÁTICO A LOS 3 MIN
  //   1) Por cada ticket se guarda: contacto (efectivo / no efectivo), cierre
  //      (completado / irrelevante) y la plantilla (se copia sola del chat).
  //   2) Al detectar tu pregunta "¿Tiene alguna consulta adicional? ... 3 min"
  //      se arranca un contador de 3:00 (con la hora del servidor).
  //   3) Si el técnico NO responde y el formulario está completo -> se clasifica y
  //      se cierra solo. Si responde -> no se cierra.
  // ==========================================================================
  const CLOSURE_FORM_STORAGE_KEY = 'shyrley_forms_v1';
  const CUSTOMER_REPLY_TIMEOUT_MS = 180000;     // 3 minutos
  const CLOSURE_TIMER_MARGIN_MS = 0;        // sin margen: 3:00 exactos
  const closureFormsByTicket = new Map();     // ticketnum -> formulario
  let closureFormsLoaded = false;
  let closurePanelRefreshTimer = null;
  let closureConversationScanTimer = null;
  let closureConversationScanBusy = false;
  let closureCurrentTicket = null;
  let closurePendingConfirmation = null;          // { ticket, at } confirmación pendiente de "Cerrar ya"

  function shyNewForm(tNum) {
    return {
      ticketnum: tNum, conversationid: null,
      classification: 'efectivo', motivo: 'completado', defaultClosure: true, obs: '', obsEdited: false, obsDirty: false, obsAuto: false, rejectionReason: '', closureDrafts: { completado: null, irrelevante: null },
      qStart: null, state: 'idle', cancelled: false, msg: '',
      updated: Date.now(), lastScan: 0, busy: false, notifiedDue: false, classifiedAs: null,
      lcFieldDrafts: {},
      qSource: null, stickyReply: false, pextType: null, authCode: null, authVoided: false, authSequenceNumber: null, authReclaimed: false
    };
  }

  function shyLoad() {
    if (closureFormsLoaded) return;
    closureFormsLoaded = true;
    try {
      const raw = JSON.parse(localStorage.getItem(CLOSURE_FORM_STORAGE_KEY) || '{}');
      const now = Date.now();
      for (const [tNum, f] of Object.entries(raw)) {
        if (!f || now - (f.updated || 0) > 7 * 24 * 3600 * 1000) continue;
        if (f.state === 'closed') continue;
        const form = Object.assign(shyNewForm(tNum), f, { busy: false, obsDirty: true });
        if (!form.lcFieldDrafts || typeof form.lcFieldDrafts !== 'object') form.lcFieldDrafts = {};
        if (!form.closureDrafts || typeof form.closureDrafts !== 'object') form.closureDrafts = { completado: null, irrelevante: null };
        // Migración: la plantilla de versiones anteriores corresponde al estado guardado.
        if (f.obs && !form.closureDrafts[f.motivo === 'irrelevante' ? 'irrelevante' : 'completado']) {
          form.closureDrafts[f.motivo === 'irrelevante' ? 'irrelevante' : 'completado'] = shySnapshot(form);
        }
        if (form.state === 'closing') form.state = 'idle';
        if (f.defaultClosure === undefined && !form.motivo) {
          form.motivo = 'completado'; form.classification = 'efectivo'; form.defaultClosure = true;
        }
        closureFormsByTicket.set(tNum, form);
      }
    } catch (e) { }
  }

  function shySave() {
    try {
      const out = {};
      for (const [tNum, f] of closureFormsByTicket.entries()) {
        out[tNum] = {
          conversationid: f.conversationid, classification: f.classification, motivo: f.motivo,
          obs: f.obs, obsEdited: f.obsEdited, obsAuto: f.obsAuto, rejectionReason: f.rejectionReason, closureDrafts: f.closureDrafts, obsCapturedKey: f.obsCapturedKey, obsEditedAt: f.obsEditedAt, qStart: f.qStart, state: f.state,
          cancelled: f.cancelled, updated: f.updated, notifiedDue: f.notifiedDue,
          qSource: f.qSource, stickyReply: f.stickyReply, pextType: f.pextType, defaultClosure: f.defaultClosure,
          lcFieldDrafts: f.lcFieldDrafts,
          authCode: f.authCode, authVoided: f.authVoided,
          authSequenceNumber: f.authSequenceNumber, authReclaimed: f.authReclaimed
        };
      }
      localStorage.setItem(CLOSURE_FORM_STORAGE_KEY, JSON.stringify(out));
    } catch (e) { }
  }

  function shyEnsureForm(tNum) {
    tNum = String(tNum || '').trim();
    if (!tNum) return null;
    let f = closureFormsByTicket.get(tNum);
    if (!f) { f = shyNewForm(tNum); closureFormsByTicket.set(tNum, f); }
    if (!f.conversationid) {
      const meta = apiTicketsByTicketNum.get(tNum);
      if (meta && meta.conversationid) f.conversationid = Number(meta.conversationid);
      else if (reduxSelectedTicketNum === tNum && reduxSelectedConvId) f.conversationid = Number(reduxSelectedConvId);
    }
    return f;
  }

  // Motivos de rechazo, intocables por el usuario. Los personalizados se guardan
  // únicamente en el navegador, nunca en las claves de la otra extensión.
  const LC_REJECTION_DEFAULTS = Object.freeze([
    'ERROR DE TOA NO VALIDO',
    'TECNICO NO ENVIA ERROR DE TOA',
    'TECNICO NO CONTESTA',
    'TECNICO NO ENVIA EVIDENCIAS SUFICIENTES',
    'TECNICO NO ENVIA EQUIPOS CORRECTOS',
    'SOT INCORRECTA',
    'SOT EN ESTADO RECHAZADA',
    'SOT EN ESTADO ATENDIDA',
    'SOT MAL GENERADA',
    'SE CIERRA TICKET A SOLICITUD DEL TECNICO'
  ]);
  const LC_REJECTION_CUSTOM_KEY = 'lucario_rejection_reasons_v1';
  function lcCustomReasons() {
    try {
      const values = JSON.parse(localStorage.getItem(LC_REJECTION_CUSTOM_KEY) || '[]');
      return Array.isArray(values) ? values.filter(x => typeof x === 'string' && x.trim()).slice(0, 100) : [];
    } catch (_) { return []; }
  }
  function lcSaveCustomReasons(values) {
    try { localStorage.setItem(LC_REJECTION_CUSTOM_KEY, JSON.stringify(values)); } catch (_) { }
  }
  function shySnapshot(f) {
    return { obs: f.obs || '', obsEdited: !!f.obsEdited, obsAuto: !!f.obsAuto,
      obsCapturedKey: f.obsCapturedKey || null, obsEditedAt: f.obsEditedAt || 0 };
  }
  function shySaveDraft(f) {
    if (!f || !['completado', 'irrelevante'].includes(f.motivo)) return;
    if (!f.closureDrafts) f.closureDrafts = { completado: null, irrelevante: null };
    f.closureDrafts[f.motivo] = shySnapshot(f);
  }
  function lcRejectionTemplate(f) {
    const name = tplGetName();
    return ['MESA MULTISKILL HITSS – RECHAZO', 'N. TICKET: ' + f.ticketnum,
      'MOTIVO: ' + (f.rejectionReason || ''), 'ESTADO: DENEGADO', 'REALIZADO POR: ' + name].join('\n');
  }
  function shyRestoreDraft(f, mode) {
    const snap = f.closureDrafts && f.closureDrafts[mode];
    const obj = snap || (mode === 'irrelevante'
      ? { obs: lcRejectionTemplate(f), obsEdited: false, obsAuto: true }
      : { obs: '', obsEdited: false, obsAuto: false });
    f.obs = obj.obs || ''; f.obsEdited = !!obj.obsEdited; f.obsAuto = !!obj.obsAuto;
    f.obsCapturedKey = obj.obsCapturedKey || null; f.obsEditedAt = obj.obsEditedAt || 0;
    f.obsDirty = true;
  }
  function lcSetRejectionReason(f, reason) {
    if (!f || f.motivo !== 'irrelevante') return;
    f.rejectionReason = reason;
    const current = String(f.obs || '');
    if (/^MOTIVO\s*:/im.test(current)) {
      f.obs = current.replace(/^MOTIVO\s*:[^\r\n]*/im, 'MOTIVO: ' + reason);
    } else if (!f.obsEdited) {
      f.obs = lcRejectionTemplate(f);
    }
    f.obsDirty = true;
    shySaveDraft(f); f.updated = Date.now(); shySave(); shyRender();
  }
  function lcRenderRejection(f) {
    const wrap = document.getElementById('lc-rejection-wrap');
    const select = document.getElementById('lc-rejection-reason');
    const customWrap = document.getElementById('lc-rejection-new-wrap');
    const deleteBtn = document.getElementById('lc-rejection-delete');
    if (!wrap || !select) return;
    const showing = !!(f && f.motivo === 'irrelevante');
    wrap.style.display = showing ? 'block' : 'none';
    if (!showing) { if (customWrap) customWrap.style.display = 'none'; return; }
    if (wrap.dataset.ticket !== f.ticketnum) {
      wrap.dataset.ticket = f.ticketnum;
      if (customWrap) customWrap.style.display = 'none';
    }
    const customs = lcCustomReasons();
    const selected = f.rejectionReason || '';
    const signature = JSON.stringify(customs);
    if (select.dataset.list !== signature) {
      select.dataset.list = signature;
      select.replaceChildren();
      const add = (value, label) => {
        const opt = document.createElement('option'); opt.value = value; opt.textContent = label; select.append(opt);
      };
      add('', 'Selecciona el motivo');
      LC_REJECTION_DEFAULTS.forEach(x => add(x, x));
      customs.forEach(x => add(x, x));
      add('__other__', 'Otro / Escribir motivo manualmente');
    }
    if (select.value !== '__other__' || !customWrap || customWrap.style.display !== 'flex') {
      if (select.value !== selected) select.value = selected;
    }
    if (!LC_REJECTION_DEFAULTS.includes(selected) && !customs.includes(selected)) select.value = '';
    if (deleteBtn) deleteBtn.style.display = customs.includes(selected) ? 'inline-flex' : 'none';
  }

  function shyNorm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function shyParseDate(s) {
    if (!s) return NaN;
    let x = String(s).trim().replace(' ', 'T').replace(/(\.\d{3})\d*/, '$1');
    if (!/[zZ]$|[+-]\d\d:?\d\d$/.test(x)) x += 'Z';
    return Date.parse(x);
  }

  function shyApplyTemplateClosure(f, text) {
    if (f.defaultClosure === false) return;
    const rejected = /\brechazo\s+general\b/i.test(text);
    f.motivo = rejected ? 'irrelevante' : 'completado';
    f.classification = rejected ? 'no_efectivo' : 'efectivo';
    if (rejected) f.rejectionReason = (text.match(/^MOTIVO\s*:[ \t]*([^\r\n]*)/im) || [,''])[1].trim();
  }

  function shyMissing(f) {
    const m = [];
    if (!f.classification) m.push('contacto');
    if (!f.motivo) m.push('cierre');
    if (!String(f.obs || '').trim()) m.push('plantilla');
    if (f.motivo === 'irrelevante' && !String(f.rejectionReason || '').trim()) m.push('motivo de rechazo');
    if (String(f.obs || '').length > 1024) m.push('plantilla demasiado larga');
    return m;
  }
  function shyIsComplete(f) { return shyMissing(f).length === 0 && String(f.obs).length <= 1024; }

  function shyNotify(title, body) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: 'shyNotify', title, body });
      }
    } catch (e) { }
  }

  // ¿Este mensaje tuyo parece una plantilla de cierre? Acepta varias formas:
  //   1) empieza con "TICKET: 0912...", "Ticket 0912...", "TICKET N° 0912...", "TICKET #0912..."
  //   2) menciona "MESA MULTISKILL" o "REALIZADO POR:"
  //   3) es un mensaje de 3+ líneas con al menos 2 líneas tipo "CAMPO: valor"
  // Nunca toma la pregunta de los 3 minutos.
  const CLOSURE_CONFIRMATION_PROMPT = '¿Tiene alguna consulta adicional? De no responder en 3 min, este ticket procederá a cerrarse. Gracias';

  // ¿Es el aviso de los 3 minutos? Vale el texto completo ("¿Tiene alguna consulta adicional? ... 3 min")
  // o solo la frase "De no responder en 3 min, este ticket procederá a cerrarse. Gracias".
  function shyIsQuestionText(text) {
    const n = shyNorm(text);
    if (!n) return false;
    if (/consulta\s+adicional/.test(n) && /3\s*min/.test(n)) return true;
    return /no\s+responder\s+en\s+3\s*min/.test(n);
  }

  function shyIsTemplate(text) {
    const t = String(text || '').trim();
    if (!t) return false;
    const n = shyNorm(t);
    if (shyIsQuestionText(t)) return false;
    if (/consulta\s+adicional/.test(n)) return false;
    return /\bmesa\s+multiskill\s+hitss\b/.test(n) ||
      /(?:^|\n)\s*[*_]*realizado\s+por\s*:/im.test(t);
  }

  // Extrae el texto visible de un mensaje que incluye imagen + descripción/plantilla.
  // Los adjuntos no se interpretan como texto: únicamente se usan campos textuales.
  function shyMessageText(message) {
    if (typeof message === 'string') return shyDecodeMessageText(message);
    if (!message || typeof message !== 'object') return '';
    const candidates = [];
    const add = (v) => { if (typeof v === 'string' && v.trim()) candidates.push(shyDecodeMessageText(v)); };
    for (const field of ['interactiontext', 'lastmessage', 'text', 'messagetext', 'caption', 'description', 'body']) add(message[field]);
    for (const key of ['message', 'payload', 'content', 'data']) {
      const node = message[key];
      if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
      for (const field of ['text', 'caption', 'interactiontext', 'messagetext', 'body', 'description']) add(node[field]);
    }
    return candidates.filter(Boolean).sort((a,b) => Number(shyIsTemplate(b)) - Number(shyIsTemplate(a)) || b.length - a.length)[0] || '';
  }

  function shyDecodeMessageText(raw) {
    let text = String(raw || '').trim();
    if (!text) return '';
    // Algunos mensajes mixtos llegan como JSON serializado con la descripción en caption/text.
    if (text.length < 40000 && /^[\[{]/.test(text)) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          const nested = [parsed.text, parsed.caption, parsed.interactiontext, parsed.messagetext,
            parsed.message?.text, parsed.message?.caption, parsed.content?.text, parsed.content?.caption]
            .filter(v => typeof v === 'string' && v.trim());
          if (nested.length) text = nested.sort((a,b) => b.length - a.length)[0];
        }
      } catch (e) { /* No es JSON, conservar el texto normal. */ }
    }
    // En mensajes HTML, retirar elementos multimedia sin perder sus leyendas o párrafos.
    if (/<(?:img|figure|p|div|br|span)\b/i.test(text)) {
      try {
        const doc = new DOMParser().parseFromString(text, 'text/html');
        doc.querySelectorAll('img,video,audio,source,script,style').forEach(el => el.remove());
        doc.querySelectorAll('br').forEach(el => el.replaceWith(doc.createTextNode('\n')));
        doc.querySelectorAll('p,div').forEach(el => el.append(doc.createTextNode('\n')));
        text = doc.body.textContent || '';
      } catch (e) { /* Conservar texto original si el HTML no se puede procesar. */ }
    }
    return text.trim();
  }

  // Captura una plantilla realmente ENVIADA por el asesor.
  // Una edición local no bloquea un mensaje posterior, pero un mensaje
  // antiguo no debe reemplazar una edición más reciente en el editor.
  function shyCaptureAdvisorTemplate(f, rawText, messageKey, sentAt = Date.now()) {
    if (!f || f.state === 'closed' || f.state === 'closing') return false;
    const text = shyDecodeMessageText(rawText);
    if (!shyIsTemplate(text)) return false;
    if (messageKey && f.obsCapturedKey === messageKey) return false;
    if (f.obsEditedAt && Number.isFinite(sentAt) && sentAt <= f.obsEditedAt) return false;
    shyApplyTemplateClosure(f, text);
    // Nunca copiar un texto de cierre completado encima del borrador de rechazo.
    if (f.defaultClosure === false && f.motivo === 'irrelevante' && !/MESA\s+MULTISKILL\s+HITSS\s*[-–]\s*RECHAZO/i.test(text)) return false;
    if (f.obs !== text) { f.obs = text; f.obsDirty = true; }
    f.obsEdited = true;       // protege el texto enviado de la plantilla automática
    f.obsAuto = false;
    f.obsCapturedKey = messageKey || ('text:' + text);
    f.obsEditedAt = 0;
    shySaveDraft(f);
    f.updated = Date.now();
    return true;
  }

  // Lee el historial y actualiza: plantilla, pregunta de los 3 min y si el técnico respondió.
  function shyAnalyze(f, rows) {
    if (!f || !Array.isArray(rows)) return;
    if (f.state === 'closed' || f.state === 'closing') return;

    const list = rows
      .filter((r) => r && r.createdate)
      .map((r) => ({ r, t: shyParseDate(r.createdate) }))
      .filter((x) => !isNaN(x.t))
      .sort((a, b) => a.t - b.t);
    const isAdvisorText = (x) => isHumanAdvisorInteraction(x.r);

    // 1) Plantilla: captura el último envío REAL del asesor, haya o no imagen.
    // El historial se consulta también cuando el mensaje no pasó por el evento en vivo.
    const tpl = [...list].reverse().find((x) => isAdvisorText(x) && shyIsTemplate(shyMessageText(x.r)));
    if (tpl) {
      const txt = shyMessageText(tpl.r);
      const key = `history:${tpl.r.uuid || tpl.r.id || tpl.t}:${txt}`;
      shyCaptureAdvisorTemplate(f, txt, key, tpl.t);
    }

    // 2) Pregunta de los 3 minutos (la última)
    const q = [...list].reverse().find((x) => {
      if (!isAdvisorText(x)) return false;
      return shyIsQuestionText(x.r.interactiontext);
    });
    const liveRecent = f.qSource === 'live' && f.qStart && Date.now() - f.qStart < 30000;
    if (!q) {
      if (liveRecent) return;   // el servidor aún no la muestra: se conserva la hora en vivo
      f.qStart = null; f.qSource = null; f.stickyReply = false;
      if (f.state !== 'error') f.state = 'idle';
      return;
    }
    if (liveRecent) {
      // se conserva la hora local de la pregunta vista en vivo
    } else if (f.qSource === 'live' && f.qStart && Math.abs(q.t - f.qStart) < 120000) {
      // es la misma pregunta que vimos en vivo: se conserva la hora local (evita desfases de reloj)
    } else if (f.qSource === 'live' && f.qStart && q.t < f.qStart - 120000) {
      // el servidor muestra una pregunta más antigua: se ignora
    } else {
      if (f.qStart !== q.t) f.stickyReply = false;
      f.qStart = q.t; f.qSource = 'server';
    }

    // 3) ¿Se cerró por fuera (a mano en la plataforma)?
    const closedOutside = list.some((x) => x.t > q.t && x.r.interactiontype === 'LOG' && /cerrad/.test(shyNorm(x.r.interactiontext)));
    if (closedOutside) { f.state = 'closed'; f.msg = 'Cerrado fuera de la extensión'; return; }

    // 4) ¿El técnico respondió después de la pregunta? (se ignoran los LOG: "MENSAJE ENTREGADO", etc.)
    const reply = list.find((x) => x.t > q.t && x.r.interactiontype !== 'LOG' && x.r.usertype !== 'ASESOR' && x.r.usertype !== 'BOT');
    if (reply || f.stickyReply) { f.state = 'replied'; return; }

    if (f.state === 'idle' || f.state === 'replied') { f.state = 'waiting'; f.notifiedDue = false; }
  }

  function shyReasonText(res) {
    const r = String((res && res.reason) || '');
    const map = {
      NO_BEARER_TOKEN: 'Sin sesión: recarga la página',
      MISSING_TICKET_META: 'Faltan datos del ticket',
      MISSING_CHANNEL_KEY: 'Falta el dato del canal',
      MISSING_OBS: 'Falta la plantilla',
      OBS_TOO_LONG: 'Plantilla de más de 1024',
      CLASSIFY_FAILED: 'No se pudo clasificar',
      CLOSE_FAILED: 'Clasificó, pero no cerró',
      NETWORK_ERROR: 'Error de red',
      TIMEOUT: 'Sin respuesta: revisa en la plataforma',
      ALREADY_CLOSING: 'Ya se está cerrando'
    };
    return map[r] || r || 'Error';
  }

  function closeTicketViaBridge(ticketMeta, classification, motivo, obs, skipClassify) {
    const reqId = 'close_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingBridgeRequests.delete(reqId);
        resolve({ ok: false, reason: 'TIMEOUT' });
      }, 25000);
      pendingBridgeRequests.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res || { ok: false });
      });
      window.postMessage({
        source: 'LUCARIO_CONTENT',
        action: 'CLOSE_TICKET',
        requestId: reqId,
        _nonce: getBridgeNonce(),
        payload: { ticketMeta, classification, motivo, obs, skipClassify: Boolean(skipClassify) }
      }, '*');
    });
  }

  async function shyFetchAndAnalyze(f, timeoutMs) {
    const meta = apiTicketsByTicketNum.get(f.ticketnum);
    if (!meta || !f.conversationid) return false;
    f.lastScan = Date.now();
    const res = await fetchConversationDetailsViaBridge(f.conversationid, meta.personid, f.ticketnum, timeoutMs);
    if (res && res.ok && Array.isArray(res.interactions) && res.interactions.length > 0) {
      shyAnalyze(f, res.interactions);
      return true;
    }
    return false;
  }

  async function shyCloseTicket(f, auto) {
    if (!f || f.busy || f.state === 'closing' || f.state === 'closed') return;
    shyApplyTemplateClosure(f, String(f.obs || ''));
    if (!shyIsComplete(f)) return;
    const meta = apiTicketsByTicketNum.get(f.ticketnum);
    if (!meta) { f.state = 'error'; f.msg = 'Faltan datos del ticket'; shyRender(); return; }

    f.busy = true;
    try {
      if (auto) {
        // Última comprobación con datos frescos: si respondió, NO se cierra.
        const verified = await shyFetchAndAnalyze(f, 15000);
        if (!verified) {
          // Nunca cerrar sin consultar al servidor: se reintenta a los 2 s, 5 s y luego cada 10 s.
          if (f.state !== 'waiting' || f.cancelled) return;
          f.verifyTries = (f.verifyTries || 0) + 1;
          if (f.verifyTries > 40) { f.state = 'error'; f.msg = 'Sin respuesta del servidor. Revisa el chat y cierra'; return; }
          f.verifyRetryAt = Date.now() + (f.verifyTries === 1 ? 2000 : f.verifyTries === 2 ? 5000 : 10000);
          return;
        }
        f.verifyTries = 0; f.verifyRetryAt = 0;
        if (f.state !== 'waiting' || f.cancelled || !f.qStart) return;
        if (Date.now() < f.qStart + CUSTOMER_REPLY_TIMEOUT_MS + CLOSURE_TIMER_MARGIN_MS) return;
      }
      // Candado entre pestañas de la plataforma (solo para el cierre automático; el manual lo decides tú)
      const lockKey = 'shy_lock_' + f.conversationid;
      try {
        if (auto && Date.now() - Number(localStorage.getItem(lockKey) || 0) < 30000) return;
        localStorage.setItem(lockKey, String(Date.now()));
      } catch (e) { }

      f.state = 'closing'; f.msg = '';
      shyRender();
      // Reintento automático solo ante error de red o timeout. Si ya quedó clasificado, no se repite la clasificación.
      const retryDelays = [2000, 5000];
      let res = null, skipClassify = f.classifiedAs === f.classification;
      for (let attempt = 0; ; attempt++) {
        res = await closeTicketViaBridge(meta, f.classification, f.motivo, String(f.obs).trim(), skipClassify);
        if (res && res.ok) break;
        const retryable = res && (res.reason === 'NETWORK_ERROR' || res.reason === 'TIMEOUT');
        if (!retryable || attempt >= retryDelays.length) break;
        if (res.classified) skipClassify = true;
        f.msg = `Reintentando cierre (${attempt + 2}/${retryDelays.length + 1})…`; shyRender();
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
      }
      if (res && res.ok) {
        f.state = 'closed';
        f.msg = auto ? 'Cerrado solo' : 'Cerrado';
        // Notificar a la página para reconciliar únicamente la bandeja,
        // sin recargar ni cambiar el chat seleccionado.

        shyNotify(`Ticket #${f.ticketnum} cerrado`, auto ? 'Cerrado solo a los 3 min ' : 'Cerrado ');
      } else {
        try { localStorage.removeItem(lockKey); } catch (e) { }
        if (res && res.step === 'CLOSE' && res.classified) f.classifiedAs = f.classification;
        f.state = 'error';
        f.msg = shyReasonText(res);
        shyNotify(`Ticket #${f.ticketnum} sin cerrar`, f.msg);
      }
    } finally {
      f.busy = false;
      f.updated = Date.now();
      shySave();
      shyRender();
    }
  }

  // Mensaje nuevo en vivo (WebSocket/Redux): reacciona al instante, sin esperar al sondeo
  function shyOnLiveMessage(m) {
    if (isDisabledInThisTab || !m) return;
    const cId = Number(m.conversationid || 0);
    if (!cId) return;
    const text = shyMessageText(m);
    const ut = String(m.usertype || '').toLowerCase();
    const uid = Number(m.userid || 0);
    if (String(m.interactiontype || '').toUpperCase() === 'LOG' || ut === 'bot' || uid === 2) return;
    if (/^\s*mensaje\s+(entregado|leido|enviado)/.test(shyNorm(text))) return;
    const isAgent = ut === 'agent' || ut === 'asesor';
    const isClient = ['client', 'cliente', 'person', 'customer', 'user'].includes(ut);
    if (!isAgent && !isClient) return; // No iniciar ni cancelar temporizadores con un remitente ambiguo

    let tNum = String(m.ticketnum || '').trim();
    if (!tNum) { const meta = apiTicketsByConvId.get(cId); if (meta && meta.ticketnum) tNum = String(meta.ticketnum).trim(); }
    if (!tNum) { for (const x of closureFormsByTicket.values()) { if (Number(x.conversationid) === cId) { tNum = x.ticketnum; break; } } }
    if (!tNum) return;

    if (isAgent) {
      const isQuestion = shyIsQuestionText(text);
      const isTemplate = !isQuestion && shyIsTemplate(text);
      if (!isQuestion && !isTemplate) return;
      const f = shyEnsureForm(tNum);
      if (!f) return;
      if (!f.conversationid) f.conversationid = cId;
      if (isTemplate) {
        shyCaptureAdvisorTemplate(f, text, `live:${m.uuid || ''}:${text}`, Date.now());
      }
      if (isQuestion && f.state !== 'closing' && f.state !== 'closed') {
        f.qStart = Date.now(); f.qSource = 'live'; f.stickyReply = false; f.notifiedDue = false;
        f.state = 'waiting';
      }
      f.updated = Date.now(); shySave(); shyRender();
    } else {
      // El técnico escribió algo: si hay cuenta atrás, se detiene al instante
      const f = closureFormsByTicket.get(tNum);
      if (f && f.qStart && (f.state === 'waiting' || f.state === 'expired')) {
        f.stickyReply = true; f.state = 'replied';
        f.updated = Date.now(); shySave(); shyRender();
      }
    }

    // Sincroniza en segundo plano con el servidor (ya no es lo urgente)
    const fx = closureFormsByTicket.get(tNum);
    if (fx) setTimeout(() => { if (!fx.busy) shyFetchAndAnalyze(fx).then(() => { shySave(); shyRender(); }); }, 700);
  }

  function shyOnDue(f) {
    if (f.busy) return;
    if (f.cancelled) { f.state = 'expired'; return; }
    if (shyIsComplete(f)) { shyCloseTicket(f, true); return; }
    f.state = 'expired';
    if (!f.notifiedDue) {
      f.notifiedDue = true;
      shyNotify(`Ticket #${f.ticketnum} venció`, `Falta: ${shyMissing(f).join(', ')}`);
    }
    shySave();
  }

  function shyFmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function shyStatusText(f) {
    const miss = shyMissing(f);
    const now = Date.now();
    switch (f.state) {
      case 'waiting': {
        const left = f.qStart + CUSTOMER_REPLY_TIMEOUT_MS + CLOSURE_TIMER_MARGIN_MS - now;
        if (f.cancelled) return `Cancelado · ${shyFmt(left)}`;
        if (left <= 0 && !miss.length) return f.verifyTries ? 'Sin respuesta del servidor · reintentando…' : 'Verificando y cerrando…';
        return miss.length ? ` ${shyFmt(left)} · falta: ${miss.join(', ')}` : ` ${shyFmt(left)} · cierra solo`;
      }
      case 'replied': return 'Respondió · no se cierra';
      case 'expired': return f.cancelled ? 'Cancelado' : (miss.length ? `Venció · falta: ${miss.join(', ')}` : 'Venció · listo para cerrar');
      case 'closing': return 'Cerrando…';
      case 'closed': return ` ${f.msg || 'Cerrado'}`;
      case 'error': return ` ${f.msg || 'Error'}`;
      default: return miss.length ? `Falta: ${miss.join(', ')}` : 'Listo · esperando tu pregunta';
    }
  }

  // Convierte el contenido REAL del editor a mayúsculas, no solo su apariencia.
  // Conserva la posición del cursor al escribir o pegar texto.
  function normalizeTemplateEditor(editor) {
    if (!editor) return '';
    const before = String(editor.value || '');
    const after = before.toLocaleUpperCase('es-PE');
    if (after !== before) {
      const from = editor.selectionStart;
      const to = editor.selectionEnd;
      editor.value = after;
      if (typeof from === 'number' && typeof to === 'number') {
        try {
          editor.setSelectionRange(
            before.slice(0, from).toLocaleUpperCase('es-PE').length,
            before.slice(0, to).toLocaleUpperCase('es-PE').length
          );
        } catch (e) { }
      }
    }
    return after;
  }

  // El cuadro crece o se encoge según la plantilla (sin scroll interno)
  function shyAutoSize(ta, force) {
    if (!ta || !ta.clientWidth) return;
    const k = ta.value.length + '|' + ta.clientWidth;
    if (!force && ta.dataset.sz === k) return;
    ta.style.height = 'auto';
    ta.style.height = (ta.scrollHeight + 2) + 'px';
    ta.dataset.sz = k;
  }

  // TOA: consulta sin datos persistentes; la sesión y el modelo de petición permanecen en la pestaña TOA.
  const lcToa = {sot:'',at:0,busy:false,result:null,request:0};
  function lcToaRowsOccupied(entry) {const rows=entry.state();return rows.length>1||rows.some(r=>r.some(Boolean));}
  function lcEquipmentInstallEntry() {
    const host=document.getElementById('lc-template-fields');
    if(!host||host.hidden||lcModes.mode!=='fields')return null;
    return lcModes.entries.find(e=>e.equipment&&e.prepare&&/^(?:EQUIPOS\s+(?:A\s+)?INSTALAR|EQUIPOS\s+ACTIVADOS)$/.test(e.label)&&e.group&&!e.group.hidden)||null;
  }
  // Vista "A instalar" de TOA (conteo de equipos y botón para preparar filas): desactivada por ahora.
  // Cambiar a true para volver a mostrarla; el resto del código no se tocó.
  const LC_TOA_EQUIPMENT_VIEW = false;
  function lcRenderToaEquipment(sot,value,busy) {
    const pane=document.getElementById('lc-toa-equipment');if(!pane)return;
    if(!LC_TOA_EQUIPMENT_VIEW){pane.hidden=true;return;}
    const data=value?.equipment;
    const ticket=lcCurrentTicket();
    const same=Boolean(sot&&ticket&&tplSotFor(ticket)===String(sot));
    const found=Boolean(same&&!busy&&value?.status==='found'&&value.equipmentEligible===true&&value.kind!=='fuera');
    pane.hidden=!found;
    pane.dataset.sot=same?String(sot):'';
    const status=document.getElementById('lc-toa-equipment-status'), cards=document.getElementById('lc-toa-equipment-counts'), apply=document.getElementById('lc-toa-equipment-prepare');
    if(!found){cards.hidden=true;apply.hidden=true;status.textContent='';return;}
    const available=data?.status==='available';
    const counts=['routers','decos','repetidores'].map(key=>{const n=Number(data?.counts?.[key]);return Number.isInteger(n)&&n>=0?Math.min(640,n):0;});
    const total=counts.reduce((a,b)=>a+b,0);
    cards.hidden=!available;
    const badges=cards.querySelectorAll('strong');counts.forEach((n,i)=>{if(badges[i])badges[i].textContent=String(n);});
    status.hidden=available&&total>0;
    status.textContent=available?'Sin equipos para instalar.':'Sin datos de equipos. Abre el detalle en TOA y vuelve a consultar.';
    const target=available&&total?lcEquipmentInstallEntry():null;
    apply.hidden=!target;
    if(target){apply.disabled=lcToaRowsOccupied(target);apply.textContent=total>24?'Preparar hasta 24 filas':'Preparar filas para instalar';}
  }
  function lcPrepareFromToa() {
    const ticket=lcCurrentTicket(),f=ticket?shyEnsureForm(ticket):null;
    if(!lcCanEditFields(f)||lcToa.busy||tplSotFor(ticket)!==lcToa.sot||lcToa.result?.equipmentEligible!==true||lcToa.result?.kind==='fuera')return;
    const data=lcToa.result?.equipment, entry=lcEquipmentInstallEntry();
    if(!entry||data?.status!=='available'||!Array.isArray(data.items)||lcToaRowsOccupied(entry))return;
    const approved=new Set(['EMTA','ONT','DECO IPTV','DECO HFC','REPETIDOR']);
    const types=[];
    for(const item of data.items.slice(0,80)){
      if(!['routers','decos','repetidores'].includes(item?.group)||!Number.isInteger(item.qty)||item.qty<1||item.qty>8)continue;
      for(let i=0;i<item.qty&&types.length<24;i++)types.push(approved.has(item.type)?item.type:'');
    }
    if(!types.length)return;
    entry.prepare(types);
    showToast('Filas preparadas. Confirma modelo y serie o MAC.', 'info');
    lcRenderToaEquipment(lcToa.sot,lcToa.result,false);
  }

  function lcToaRender(sot) {
    const box=document.getElementById('lc-toa-status');
    if (!box) return;
    box.style.display=sot?'block':'none';
    const value=lcToa.sot===sot?lcToa.result:null;
    lcRenderToaEquipment(sot,value,lcToa.sot===sot&&lcToa.busy);
    if (!sot) return;
    const mark=box.querySelector('.lc-toa-dot');
    const text=box.querySelector('.lc-toa-message');
    const desc=box.querySelector('.lc-toa-worktype');
    const statuses={started:'INICIADA',pending:'PENDIENTE',suspended:'SUSPENDIDA',completed:'COMPLETADA',notdone:'NO REALIZADA',cancelled:'CANCELADA'};
    const colors={started:'#25a75a',pending:'#e6b44b',suspended:'#ea9d42',completed:'#459de4',notdone:'#c46d6d',cancelled:'#8792a6'};
    box.dataset.state = !lcToa.busy && value?.status === 'found' ? value.activityStatus : '';
    if (lcToa.busy && lcToa.sot===sot) {
      text.textContent='Consultando TOA…';desc.textContent='';mark.style.background='#71849e';return;
    }
    if (!value) {text.textContent='TOA: pendiente de consulta';desc.textContent='';mark.style.background='#71849e';return;}
    if (value.status==='found') {
      text.textContent=value.kind==='fuera' ? 'Fuera de TOA' : `TOA · ${statuses[value.activityStatus]||value.activityStatus.toUpperCase()}`;
      desc.textContent=value.workType || (value.kind==='fuera' ? 'Servicio no disponible' : 'Tipo de Orden no disponible');
      mark.style.background=colors[value.activityStatus]||'#8792a6';
      return;
    }
    mark.style.background='#8792a6';desc.textContent='';
    if (value.status==='not_found') text.textContent='SOT no encontrada en TOA';
    else if (value.status==='needs_calibration') text.textContent='Busca una SOT manualmente en la pestaña TOA (una vez).';
    else if (value.status==='no_tab') text.textContent='Abre TOA con sesión iniciada en Edge';
    else if (value.status==='reload_toa') text.textContent='Recarga la pestaña de TOA y vuelve a intentarlo';
    else if (value.status==='auth') text.textContent='TOA: revisa tu sesión y vuelve a buscar manualmente';
    else text.textContent='TOA: consulta no disponible';
  }
  function lcToaLookup(sot,force=false) {
    if (!/^\d{5,12}$/.test(String(sot||''))) return;
    const now=Date.now();
    if (!force && lcToa.sot===sot && (lcToa.busy || now-lcToa.at<60000)) return;
    lcToa.sot=sot;lcToa.at=now;lcToa.busy=true;lcToa.result=null;
    const request=++lcToa.request;
    lcToaRender(sot);
    try {
      chrome.runtime.sendMessage({action:'lcToaLookup',sot},(res)=>{
        if (request!==lcToa.request || lcToa.sot!==sot) return;
        lcToa.busy=false;
        const error=chrome.runtime.lastError;
        lcToa.result=error?{status:'error'}:(res && res.ok?res.result:{status:res?.status||'error'});
        const ticket=lcCurrentTicket();
        if(ticket&&tplSotFor(ticket)===sot&&!isDisabledInThisTab)lcToaRender(sot);
      });
    } catch (_) {lcToa.busy=false;lcToa.result={status:'error'};lcToaRender(sot);}
  }

  // Únicamente para el HTML local; nunca expone controles de consulta en Laraigo.
  if (location.protocol === 'file:') window.__lucarioSimRefreshToa = (sot) => lcToaLookup(sot, true);

  // Otros tickets con la cuenta de 3 min en marcha: se muestran abajo mientras gestionas el chat actual.
  function shyRenderPending(currentTicket) {
    const box = document.getElementById('shy-pending');
    if (!box) return;
    const now = Date.now();
    const items = [];
    for (const g of closureFormsByTicket.values()) {
      if (String(g.ticketnum) === String(currentTicket)) continue;
      if (g.state !== 'waiting' || !g.qStart || g.cancelled) continue;
      const left = g.qStart + CUSTOMER_REPLY_TIMEOUT_MS + CLOSURE_TIMER_MARGIN_MS - now;
      items.push({ num: g.ticketnum, left });
    }
    items.sort((a, b) => a.left - b.left);
    const signature = items.map(i => i.num + ':' + shyFmt(i.left)).join('|');
    if (box.dataset.sig === signature) return;
    box.dataset.sig = signature;
    box.hidden = items.length === 0;
    if (!items.length) { box.replaceChildren(); return; }
    const title = document.createElement('div');
    title.className = 'shy-pending-title';
    title.textContent = 'Por cerrarse';
    const rows = items.map(({ num, left }) => {
      const row = document.createElement('div');
      row.className = 'shy-pending-item';
      row.style.setProperty('--ring', String(Math.max(0, Math.min(1, left / CUSTOMER_REPLY_TIMEOUT_MS))));
      const label = document.createElement('span');
      label.textContent = `#${num}`;
      const time = document.createElement('span');
      time.className = 'shy-pending-time';
      time.textContent = shyFmt(left);
      row.append(label, time);
      return row;
    });
    box.replaceChildren(title, ...rows);
  }

  function shyRender() {
    const card = document.getElementById('shy-card');
    if (!card) return;
    const sel = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
    const f = sel ? shyEnsureForm(sel) : null;
    const $ = (id) => document.getElementById(id);
    shyRenderPending(f ? f.ticketnum : null);
    if (f) tplAutoFill(f);
    lcRenderRejection(f);
    tplRenderPext(f);
    tplRenderAuth(f);
    lcAssistModeRender(f);

    $('shy-ticket').textContent = f ? `#${f.ticketnum}` : '—';
    const sotEl = $('shy-sot');
    if (sotEl) {
      const sotVal = f ? tplSotFor(f.ticketnum) : '';
      sotEl.style.display = sotVal ? 'inline-block' : 'none';
      sotEl.textContent = sotVal ? `SOT ${sotVal}` : '';
      sotEl.dataset.copy = sotVal || '';
      lcToaRender(sotVal);
      if (sotVal && !isDisabledInThisTab) lcToaLookup(sotVal);
    }
    $('shy-ticket').dataset.copy = f ? String(f.ticketnum) : '';
    const ta = $('shy-obs');
    const setSel = (id, on) => { const el = $(id); if (el) el.classList.toggle('selected', Boolean(on)); };

    if (!f) {
      setSel('shy-efectivo', false); setSel('shy-noefectivo', false);
      setSel('shy-completado', false); setSel('shy-irrelevante', false);
      if (document.activeElement !== ta) ta.value = '';
      $('shy-status').textContent = 'Abre un chat';
      $('shy-close').disabled = true; $('shy-cancel').disabled = true;
    } else {
      setSel('shy-efectivo', f.classification === 'efectivo');
      setSel('shy-noefectivo', f.classification === 'no_efectivo');
      setSel('shy-completado', f.motivo === 'completado');
      setSel('shy-irrelevante', f.motivo === 'irrelevante');
      const changedChat = closureCurrentTicket !== f.ticketnum;
      if (changedChat || f.obsDirty || (document.activeElement !== ta && ta.value !== f.obs)) {
        ta.value = String(f.obs || '').toLocaleUpperCase('es-PE'); f.obsDirty = false;
      }
      closureCurrentTicket = f.ticketnum;
      $('shy-status').textContent = shyStatusText(f);
      $('shy-status').dataset.state = f.state;
      // Anillo de 3 min: fracción de tiempo que queda (1 = recién enviado, 0 = vencido).
      if (f.state === 'waiting' && f.qStart) {
        const left = f.qStart + CUSTOMER_REPLY_TIMEOUT_MS + CLOSURE_TIMER_MARGIN_MS - Date.now();
        $('shy-status').style.setProperty('--ring', String(Math.max(0, Math.min(1, left / CUSTOMER_REPLY_TIMEOUT_MS))));
      }
      const finished = f.state === 'closing' || f.state === 'closed';
      $('shy-close').disabled = finished || !shyIsComplete(f);
      $('shy-cancel').disabled = finished;
      $('shy-cancel').textContent = f.cancelled ? 'Reactivar' : 'Cancelar auto';
    }

    // Confirmación de "Cerrar ya" (dentro del panel, se oculta sola a los 6 s)
    const conf = Boolean(f && closurePendingConfirmation && closurePendingConfirmation.ticket === f.ticketnum && Date.now() - closurePendingConfirmation.at < 6000 &&
      shyIsComplete(f) && f.state !== 'closing' && f.state !== 'closed');
    if (!conf) closurePendingConfirmation = null;
    $('shy-confirm').style.display = conf ? 'grid' : 'none';
    $('shy-actions').style.display = conf ? 'none' : 'flex';
    // La pregunta sale en la línea de estado, sin mover nada: así "Sí" queda justo donde estaba
    // "Cerrar ya" y se puede cerrar con dos clics en el mismo sitio.
    $('shy-status').style.display = '';
    if (conf) $('shy-status').textContent = `¿Cerrar #${f.ticketnum}?`;

    shyAutoSize($('shy-obs'));
  }

  function shyUiTick() {
    if (isDisabledInThisTab) { shyRender(); return; }
    const now = Date.now();
    for (const f of closureFormsByTicket.values()) {
      if (f.state === 'waiting' && f.qStart && now >= f.qStart + CUSTOMER_REPLY_TIMEOUT_MS + CLOSURE_TIMER_MARGIN_MS && now >= (f.verifyRetryAt || 0)) shyOnDue(f);
    }
    if (!document.hidden) shyRender(); // con la pestaña oculta no se redibuja; el cierre automático de arriba sigue
  }

  function shyScanInterval(f, isSelected) {
    if (isSelected) return 1500;
    if (f.state === 'waiting') return 5000;
    return 45000;
  }

  async function shyScan() {
    if (closureConversationScanBusy || isDisabledInThisTab) return;
    closureConversationScanBusy = true;
    try {
      const sel = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
      if (sel) shyEnsureForm(sel);
      const now = Date.now();
      for (const [tNum, f] of [...closureFormsByTicket.entries()]) {
        if (!f.conversationid) shyEnsureForm(tNum);
        const touched = (!f.defaultClosure && (f.classification || f.motivo)) || f.obsEdited || f.qStart;
        if (!touched && tNum !== sel && now - f.updated > 20 * 60 * 1000) { closureFormsByTicket.delete(tNum); continue; }
        if (!f.conversationid || ['closed', 'closing'].includes(f.state) || f.busy) continue;
        if (now - f.lastScan < shyScanInterval(f, tNum === sel)) continue;
        await shyFetchAndAnalyze(f);
        await new Promise((r) => setTimeout(r, 400));
      }
      shySave();
      shyRender();
    } catch (e) {
    } finally {
      closureConversationScanBusy = false;
    }
  }

  // ==========================================================================
  // PLANTILLAS (v2.2): captura el N° de ticket y el nombre del asesor.
  // ==========================================================================
  const TPL_SUFFIX = ' - ADP MULTISKILL HITSS';

  const TPL_DEFS = [
    { key: 'activacion',   label: 'Activación' },
    { key: 'plan',         label: 'Cambio de plan' },
    { key: 'equipo',       label: 'Cambio de equipo' },
    { key: 'mesh',         label: 'Registro de repetidor / Activación Mesh' },
    { key: 'registro',     label: 'Registro de equipo' },
    { key: 'reenvio',      label: 'Reenvío' },
    { key: 'traslado',     label: 'Traslado externo' },
    { key: 'traslado_interno', label: 'Traslado interno' },
    { key: 'desactivacion_mesh', label: 'Desactivación Mesh' },
    { key: 'plume_activacion', label: 'Activación Plume' },
    { key: 'plume_desactivacion', label: 'Desactivación Plume' },
    { key: 'cintillo_hfc', label: 'Cintillos HFC' },
    { key: 'cintillo_ftth', label: 'Cintillos FTTH' },
    { key: 'pext_ftth_sin', label: 'PEXT FTTH · Sin servicio' },
    { key: 'pext_ftth_niveles', label: 'PEXT FTTH · Niveles fuera de rango' },
    { key: 'pext_hfc_inter', label: 'PEXT HFC · Problemas de intermitencia' },
    { key: 'pext_hfc_sin', label: 'PEXT HFC · Sin servicio' },
    { key: 'pext_hfc_catv', label: 'PEXT HFC · Mala señal CATV básico/digital' },
    { key: 'mantto', label: 'Generación de Mantto' }
  ];

  // Tipos de derivación a PEXT según la tecnología (alimentan el combo del panel de Cierre).
  const TPL_PEXT = {
    ftth: [
      { key: 'pext_ftth_sin', label: 'SIN SERVICIO' },
      { key: 'pext_ftth_niveles', label: 'NIVELES FUERA DE RANGO' }
    ],
    hfc: [
      { key: 'pext_hfc_inter', label: 'PROBLEMAS DE INTERMITENCIA' },
      { key: 'pext_hfc_sin', label: 'SIN SERVICIO' },
      { key: 'pext_hfc_catv', label: 'MALA SEÑAL CATV BASICO/DIGITAL' }
    ]
  };

  // Plantillas por defecto. {TICKET} y {ASESOR} se reemplazan solos.
  // El usuario puede cambiarlas desde la tuerca (⚙) y se guardan en este navegador.
  const TPL_CUSTOM_KEY = 'lc_tpl_custom';
  const TPL_WHO = 'REALIZADO POR: {ASESOR}' + TPL_SUFFIX;
  const TPL_HEAD = 'MESA MULTISKILL HITSS - ';
  const TPL_DEFAULTS = {
    registro: ['TICKET: {TICKET}', TPL_HEAD + 'REGISTRO DE EQUIPO', 'EQUIPOS REGISTRADOS: ', 'ESTADO: REGISTRADO', TPL_WHO].join('\n'),
    activacion: ['TICKET: {TICKET}', TPL_HEAD + 'ACTIVACION', 'EQUIPOS ACTIVADOS: ', '', 'ESTADO:  ACTIVADO', TPL_WHO].join('\n'),
    plan: ['TICKET: {TICKET}', TPL_HEAD + 'CAMBIO DE PLAN', '', 'EQUIPOS ACTIVOS: ', '', 'EQUIPOS RETIRAR: ', '', 'EQUIPOS INSTALAR: ', '', 'ESTADO: ATENDIDO', TPL_WHO].join('\n'),
    equipo: ['TICKET: {TICKET}', TPL_HEAD + 'CAMBIO DE EQUIPO', 'EQUIPOS RETIRAR: ', '', 'EQUIPOS INSTALAR: ', '', 'CODIGO DE AUT.: ', 'ESTADO:  ACTIVADO', 'REALIZADO POR: {ASESOR}'].join('\n'),
    mesh: ['TICKET: {TICKET}', TPL_HEAD + 'ACTIVACION MESH', 'SERIE REPETIDOR: ', 'ESTADO: REGISTRADO', TPL_WHO].join('\n'),
    reenvio: ['TICKET: {TICKET}', TPL_HEAD + 'REENVÍO', 'EQUIPOS CON REENVIO DE SEÑAL: ', '', 'CONFORMIDAD:  ATENDIDO', TPL_WHO].join('\n'),
    traslado: ['TICKET: {TICKET}', TPL_HEAD + 'TRASLADO EXTERNO', 'EQUIPOS ACTIVADOS: ', '', 'ESTADO:  ACTIVADO', TPL_WHO].join('\n'),
    traslado_interno: ['TICKET: {TICKET}', TPL_HEAD + 'TRASLADO INTERNO', 'EQUIPOS ACTIVADOS: ', '', 'ESTADO:  ACTIVADO', TPL_WHO].join('\n'),
    desactivacion_mesh: ['TICKET: {TICKET}', TPL_HEAD + 'DESACTIVACION MESH', 'SERIE REPETIDOR: ', 'ESTADO: ATENDIDO', TPL_WHO].join('\n'),
    plume_activacion: ['TICKET: {TICKET}', TPL_HEAD + 'ACTIVACIÓN PLUME', 'SERIE REPETIDOR: ', 'MAC REPETIDOR: ', 'CORREO: ', 'ESTADO: ATENDIDO', TPL_WHO].join('\n'),
    plume_desactivacion: ['TICKET: {TICKET}', TPL_HEAD + 'DESACTIVACION PLUME', 'SERIE REPETIDOR: ', 'MAC REPETIDOR: ', 'ESTADO: ATENDIDO', TPL_WHO].join('\n'),
    cintillo_hfc: ['TICKET: {TICKET}', TPL_HEAD + 'CONSULTA DE CINTILLOS HFC', 'PLANO: ', 'DETALLE CINTILLOS: ', TPL_WHO].join('\n'),
    cintillo_ftth: ['TICKET: {TICKET}', TPL_HEAD + 'CONSULTA DE CINTILLOS FTTH', 'PLANO: ', 'DETALLE CINTILLOS: ', TPL_WHO].join('\n'),

    // ---- Derivación a PEXT · FTTH ----
    pext_ftth_sin: [
      'MESA MULTISKILL HITSS - DERIVACIÓN PEXT', 'SIN SERVICIO FTTH', 'N. TICKET: {TICKET}',
      'FAT: ', 'BORNE DE FAT: ', 'SERIE PON: ', 'POTENCIA ÓPTICA: ', 'DIRECCIÓN FAT: ', 'PLANO: ',
      'SOT derivada: ', 'CINTILLO CLI: ', 'CINTILLO REF: ', 'TÉCNICO: ', 'CONTRATA: ', 'RPC TEC: ', 'OBS: ', TPL_WHO
    ].join('\n'),
    pext_ftth_niveles: [
      'MESA MULTISKILL - DERIVACION PEXT', 'NIVELES FUERA DE RANGO', 'N. TICKET: {TICKET}',
      'ONT: ', 'PLANO: ', 'FAT: ', 'BORNE DE FAT: ', 'POTENCIA ÓPTICA: ', 'DIRECCIÓN DE FAT: ',
      'CINTILLO CLI: ', 'CINTILLO REF: ', 'ATIENDE EN DOMICILIO: ', 'TÉCNICO: ', 'CONTRATA: ', 'RPC TEC: ', 'OBS: ', TPL_WHO
    ].join('\n'),

    // ---- Derivación a PEXT · HFC ----
    pext_hfc_inter: [
      'MESA MULTISKILL - DERIVACION PEXT', 'PROBLEMAS DE INTERMITENCIA', 'N. TICKET: {TICKET}',
      'MAC CM:', 'Niveles TAP: Us= Ds=', 'Niveles CM: Us= Ds=', 'SNR: Us-Ds: ', 'Modulación: Us-Ds: ',
      'Atenuación: mts.', 'Ubicacion TAP:', 'TORRE: PISO:', 'Plano:', 'Valor TAP: ',
      'Cintillo CLI:', 'Cintillo REF:', 'OBS:'
    ].join('\n'),
    pext_hfc_sin: [
      'MESA MULTISKILL - DERIVACION PEXT', 'SIN SERVICIO HFC', 'N. TICKET: {TICKET}',
      'Tipo SOT:', 'CMTS:', 'VALOR TAP:', 'MAC:', 'NIVELES: US / DS', 'DIRECCIÓN TAP:', 'PLANO :',
      'Distrito:', 'TORRE: PISO:', 'CINTILLO CLI:', 'CINTILLO REF:', 'OBS:', TPL_WHO
    ].join('\n'),
    pext_hfc_catv: [
      'MESA MULTISKILL - DERIVACION PEXT', 'MALA SEÑAL CATV BASICO/DIGITAL', 'N. TICKET: {TICKET}',
      'IN BAND SNR / SINGAL POWER:', 'FRECUENCIA INBAND:', 'ERRORES /CORRECCIONES:', 'CANAL TV PRUEBA:',
      'OBB SNR / SINGAL POWER:', 'Valor TAP:', 'Ubicacion TAP:', 'TORRE: PISO:', 'Plano:',
      'Cintillo CLI:', 'Cintillo REF:', 'OBS:PRUEBA EN TAP IMAGEN PIXELEADO', TPL_WHO
    ].join('\n'),

    // ---- SOT Generación de Mantto ----
    mantto: [
      'MESA MULTISKILL HITSS - SOT GENERACION MANTTO', 'N. TICKET: {TICKET}', 'MOTIVO:', 'TECNICO:', 'CONTRATA:', TPL_WHO
    ].join('\n')
  };

  function tplLoadCustom() {
    try {
      const o = JSON.parse(localStorage.getItem(TPL_CUSTOM_KEY) || '{}');
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }
  function tplSaveCustom(o) {
    try { localStorage.setItem(TPL_CUSTOM_KEY, JSON.stringify(o)); } catch (e) { }
  }
  function tplGetRaw(key) {
    const c = tplLoadCustom();
    const legacy = {
      cintillo_hfc: ['TICKET: {TICKET}', TPL_HEAD + 'CONSULTA DE CINTILLOS HFC', 'PLANO: ', 'TAP:   X   SATURADO', TPL_WHO].join('\n'),
      cintillo_ftth: ['TICKET: {TICKET}', TPL_HEAD + 'CONSULTA DE CINTILLOS FTTH', 'PLANO: ', 'FAT    SATURADO', TPL_WHO].join('\n')
    };
    if (legacy[key] && c[key] === legacy[key]) { delete c[key]; tplSaveCustom(c); }
    return (typeof c[key] === 'string' && c[key].trim()) ? c[key] : (TPL_DEFAULTS[key] || '');
  }

  // Identificación del técnico y la contrata compartida entre PEXT FTTH
  // y SOT Generación Mantto. Un teléfono solo se usa si está etiquetado.
  let tplPhoneCache = null; // último teléfono hallado por texto (evita recorrer el DOM en cada render)
  function tplFtthContactFields(conversationText) {
    const text = String(conversationText || '');
    const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-PE');
    const header = text.match(/\bhola\s*[,;:]?\s*soy\s+el\s+t[eé]cnico\s+([^\r\n]+?)\s+del\s+departamento\b/i);
    const contract = text.match(/\b(?:de\s+la\s+contrata|contrata)\s*:?\s*([^\r\n,]+?)(?=\s*,?\s*(?:necesito\s+ayuda|solicito\s+apoyo|para\s+gesti[oó]n|con\s+la\s+sot|\bregi[oó]n\s*:)|[\r\n]|$)/i);
    const phone = text.match(/\b(?:RPC\s*(?:TEC|T[EÉ]CNICO)?|TEL[EÉ]FONO\s*(?:DEL\s+)?T[EÉ]CNICO|CELULAR\s*(?:DEL\s+)?T[EÉ]CNICO|N[UÚ]MERO\s*(?:DEL\s+)?T[EÉ]CNICO)\s*[:=]\s*([+\d][\d\s()+.-]{5,22})/i);
    // Si no viene "RPC TEC" en el chat, usar el Teléfono de la ficha del contacto
    // actualmente visible. No confundir con "Teléfono alternativo" ni con el
    // número del canal de WhatsApp de la empresa.
    const readContactPhone = () => {
      const norm = (t) => String(t || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const valueOf = (label) => {
        const digits = (label.nextElementSibling?.textContent || '').replace(/\D/g, '');
        return digits.length >= 9 && digits.length <= 15 ? digits : '';
      };
      const panel = document.querySelector('.jss184');
      if (panel) {
        for (const label of panel.querySelectorAll('.jss191')) {
          if (norm(label.textContent) === 'telefono') { const d = valueOf(label); if (d) return d; }
        }
      }
      // Respaldo: los nombres de clase jss cambian entre versiones de Laraigo; se busca la etiqueta
      // exacta "Teléfono" (no "Teléfono alternativo"). Se limita a 1 consulta por segundo.
      const now = Date.now();
      const tk = String(reduxSelectedTicketNum || '');
      if (tplPhoneCache && tplPhoneCache.tk === tk && now - tplPhoneCache.at < 1000) return tplPhoneCache.value;
      const widget = document.getElementById('lucario-container');
      let found = '';
      for (const el of document.querySelectorAll('div, span, p, label, dt, th, td')) {
        if (el.children.length || (widget && widget.contains(el)) || norm(el.textContent) !== 'telefono') continue;
        found = valueOf(el);
        if (found) break;
      }
      tplPhoneCache = { at: now, tk, value: found };
      return found;
    };
    const labeledRpc = phone ? phone[1].trim().replace(/\s+/g, ' ') : '';
    return {
      tecnico: clean(header && header[1]),
      contrata: clean(contract && contract[1]),
      rpc: labeledRpc || readContactPhone()
    };
  }

  function tplFillFtthFields(key, rawText, context) {
    if (key !== 'pext_ftth_sin' && key !== 'pext_ftth_niveles' && key !== 'mantto') return rawText;
    const info = tplFtthContactFields(context);
    const obs = key === 'pext_ftth_sin' ? 'FAT SIN SERVICIO' : 'FAT CON NIVELES FUERA DE RANGO';
    return String(rawText).split('\n').map((line) => {
      const match = line.match(/^(\s*)(T[EÉ]CNICO|CONTRATA|RPC\s*TEC|OBS)\s*:\s*(.*)$/i);
      if (!match) return line;
      const field = match[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ');
      // Mantenimiento solo completa TECNICO y CONTRATA; MOTIVO permanece editable.
      if (key === 'mantto' && field !== 'TECNICO' && field !== 'CONTRATA') return line;
      const value = field === 'TECNICO' ? info.tecnico : field === 'CONTRATA' ? info.contrata : field === 'RPC TEC' ? info.rpc : obs;
      // Conservar cualquier valor preconfigurado en una plantilla personalizada.
      return match[3].trim() ? line : `${match[1]}${match[2]}: ${value}`.trimEnd();
    }).join('\n');
  }

  function tplBuild(key, ticket, name, context = '') {
    const raw = tplGetRaw(key).split('{TICKET}').join(ticket).split('{ASESOR}').join(name);
    return tplFillFtthFields(key, raw, context).toLocaleUpperCase('es-PE');
  }

  function tplGetName() {
    return advisorProfile.name;
  }

  // Las plantillas se eligen por el Submotivo del formato y, cuando corresponde,
  // el Servicio define la operación específica. Los mensajes libres del chat no
  // constituyen por sí solos un nuevo submotivo.
  function tplTech(servicio, sub, full) {
    let tech = (servicio.match(/\b(hfc|ftth)\b/) || [])[1] || (sub.match(/\b(hfc|ftth)\b/) || [])[1];
    if (!tech && full) {
      const all = [...full.matchAll(/\b(hfc|ftth)\b/g)];
      if (all.length) tech = all[all.length - 1][1];
    }
    return tech || null;
  }

  // Tipo de trabajo indicado por "Servicio:". No se infiere del nombre del submotivo.
  function tplServiceKind(servicio) {
    if (/baja\s+de\s+accesorio/.test(servicio)) return 'baja_accesorio';
    if (/accesorio\s+adicional/.test(servicio)) return 'accesorio';
    if (/cambio\s+de\s+plan/.test(servicio)) return 'plan';
    if (/cambio\s+de\s+equipo/.test(servicio)) return 'equipo';
    if (/traslado\s+interno/.test(servicio)) return 'traslado_interno';
    if (/traslado\s+externo/.test(servicio)) return 'traslado';
    if (/entrega\s+mesh|registro\s+(?:de\s+)?repetidor(?:es)?/.test(servicio)) return 'entrega_mesh';
    return null;
  }

  // Selección basada en los campos del formato técnico.
  // Submotivos específicos admitidos: Reenvío, Consulta de cintillos,
  // Generación de Mantto y Derivación PEXT. Activaciones y Registro de Mesh
  // requieren la información de Servicio para distinguir variantes.
  // "Cambio de plan/equipo", "Traslado" y "Mesh" no se aceptan como
  // submotivos independientes para generar plantillas.
  function tplKeyFromText(sub, servicio, full) {
    const intent = `${sub||''} ${servicio||''}`;
    if (!intent.trim()) return null;
    const kind = tplServiceKind(servicio);

    // El submotivo manda: "Generar SOT mantto" no debe perderse por el texto de Servicio
    // (p. ej. "HFC/SIAC - TRASLADO INTERNO").
    if (/(?:generar|generacion)(?:\s+de)?(?:\s+sot)?\s+(?:mantto|manto|mantenimiento)/.test(String(sub || ''))) return 'mantto';
    // Lo mismo para los demás submotivos específicos: si el Submotivo lo dice, el Servicio
    // (p. ej. "HFC/SIAC - TRASLADO EXTERNO") no debe convertirlo en otra plantilla.
    const subText = String(sub || '');
    if (/derivacion\s+(?:a\s+)?pext|derivacion\s+a\s+planta\s+externa/.test(subText)) {
      const tech = tplTech(servicio, sub, full);
      return tech ? 'pext_' + tech : 'pext_?';
    }
    if (/consulta\s+de\s+cintillos?/.test(subText)) {
      const tech = tplTech(servicio, sub, full);
      return tech === 'hfc' ? 'cintillo_hfc' : tech === 'ftth' ? 'cintillo_ftth' : 'cintillo_?';
    }
    if (/registro\s+(?:de\s+)?(?:mesh|medh|repetidor(?:es)?)/.test(subText)) return kind === 'baja_accesorio' ? 'desactivacion_mesh' : 'mesh';
    if (/reenvio/.test(intent)) return 'reenvio';
    if (/cambio\s+de\s+plan/.test(intent)) return 'plan';
    if (/cambio\s+de\s+equipo/.test(intent)) return 'equipo';
    if (/traslado\s+interno/.test(intent)) return 'traslado_interno';
    if (/traslado\s+externo|traslado/.test(intent)) return 'traslado';
    if (/(?:generar|generacion)(?:\s+de)?(?:\s+sot)?\s+(?:mantto|manto|mantenimiento)/.test(intent)) return 'mantto';
    if (/derivacion\s+(?:a\s+)?pext|derivacion\s+a\s+planta\s+externa/.test(intent)) {
      const tech = tplTech(servicio, sub, full);
      return tech ? 'pext_' + tech : 'pext_?';
    }
    if (/consulta\s+de\s+cintillos?/.test(intent)) {
      const tech = tplTech(servicio, sub, full);
      if (tech === 'hfc') return 'cintillo_hfc';
      if (tech === 'ftth') return 'cintillo_ftth';
      return 'cintillo_?';
    }
    if (/registro\s+(?:de\s+)?(?:mesh|medh|repetidor(?:es)?)/.test(intent)) {
      if (kind === 'baja_accesorio') return 'desactivacion_mesh';
      // Registro de Mesh / Repetidor identifica la categoría incluso si
      // el campo Servicio usa un nombre diferente al de ENTREGA MESH.
      return 'mesh';
    }
    if (/activaciones?|instalacion(?:es)?/.test(intent)) {
      switch (kind) {
        case 'plan': return 'plan';
        case 'equipo': return 'equipo';
        case 'traslado': return 'traslado';
        case 'traslado_interno': return 'traslado_interno';
        case 'accesorio':
        case 'entrega_mesh': return 'mesh';
        case 'baja_accesorio': return 'desactivacion_mesh';
        default: return 'activacion';
      }
    }
    if (kind) return ({entrega_mesh:'mesh',accesorio:'mesh',baja_accesorio:'desactivacion_mesh'})[kind]||kind;
    return null;
  }

  // Opciones del combo de derivación según el grupo detectado
  function tplPextOptions(group) {
    if (group === 'pext_ftth') return TPL_PEXT.ftth;
    if (group === 'pext_hfc') return TPL_PEXT.hfc;
    return null;
  }

  let tplCache = { ticket: null, at: 0, key: null };
  const TPL_PRIMARY_SOT_STORAGE_KEY = 'lucario_primary_sot_by_ticket_v1';
  const tplPrimarySotByTicket = new Map();
  try {
    const savedPrimarySots = JSON.parse(localStorage.getItem(TPL_PRIMARY_SOT_STORAGE_KEY) || '{}');
    for (const [ticket, sot] of Object.entries(savedPrimarySots)) {
      if (/^\d{5,12}$/.test(String(ticket)) && /^\d{5,12}$/.test(String(sot))) {
        tplPrimarySotByTicket.set(String(ticket), String(sot));
      }
    }
  } catch (_) { }

  function tplRememberPrimarySot(ticket, sot) {
    const tNum = String(ticket || '').trim();
    const value = String(sot || '').trim();
    if (!/^\d{5,12}$/.test(tNum) || !/^\d{5,12}$/.test(value) || tplPrimarySotByTicket.has(tNum)) return;
    tplPrimarySotByTicket.set(tNum, value);
    // Mantener acotado el almacenamiento local al historial reciente de tickets.
    while (tplPrimarySotByTicket.size > 1000) tplPrimarySotByTicket.delete(tplPrimarySotByTicket.keys().next().value);
    try {
      localStorage.setItem(TPL_PRIMARY_SOT_STORAGE_KEY, JSON.stringify(Object.fromEntries(tplPrimarySotByTicket)));
    } catch (_) { }
  }

  // Texto de las solicitudes del técnico (historial por API + burbujas visibles del chat)
  function tplCollectText(sel) {
    let text = getApiCollectedTextForTicket(sel) || '';
    if (!/servicio\s*:/i.test(text) || !/sub\s*motivo\s*:\s*\S/i.test(text)) {
      try {
        const { minLeft, maxRight } = getChatColumnBounds();
        const nodes = document.querySelectorAll('[class*="message"], [class*="bubble"], [class*="chat"], p, div, span');
        for (const node of nodes) {
          if (isElementInOurOverlay(node)) continue;
          if (node.offsetParent === null) continue;
          const r = node.getBoundingClientRect();
          if (r.left < minLeft - 30 || r.left > maxRight) continue;
          const t = node.innerText || '';
          if (/(servicio|sub\s*motivo)\s*:/i.test(t)) text += '\n' + t;
        }
      } catch (e) { }
    }
    return text;
  }

  // El tipo de plantilla lo decide "Submotivo:"; "Servicio:" aporta FTTH/HFC (cintillos y PEXT)
  // y afina los submotivos genéricos. Se toma siempre la ÚLTIMA solicitud del chat.
  function tplDetect(sel) {
    const now = Date.now();
    if (tplCache.ticket === sel && now - tplCache.at < (tplCache.key ? 3000 : 150)) return tplCache.key;
    let key = null;
    let sot = '';
    try {
      const text = tplCollectText(sel);
      const lastOf = (re) => {
        const all = [...text.matchAll(re)];
        return all.length ? all[all.length - 1][1].trim() : '';
      };
      const servicio = shyNorm(lastOf(/(?<![\p{L}])servicio[ \t]*:[ \t]*([^\r\n]+)/giu));
      const sub = shyNorm(lastOf(/sub[ \t]*motivo[ \t]*:[ \t]*([^\r\n]+)/gi));
      key = lcRefineTemplate(tplKeyFromText(sub, servicio, ""), servicio, sub, text);
      // La primera SOT del contexto del ticket es la primaria. Una respuesta
      // posterior del técnico puede mencionar otra y no debe sustituirla.
      const sots = [...text.matchAll(/SOT\s*[:#-]?\s*(\d{5,12})/gi)];
      sot = tplPrimarySotByTicket.get(String(sel)) || (sots.length ? sots[0][1] : '');
      if (sot) tplRememberPrimarySot(sel, sot);
    } catch (e) { }
    tplCache = { ticket: sel, at: now, key, sot };
    return key;
  }

  function tplSotFor(sel) {
    tplDetect(sel);
    return (tplCache.ticket === sel && tplCache.sot) || '';
  }

  // Copia texto al portapapeles (con respaldo para páginas sin permiso directo)
  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) { }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  // Reconocimiento inmediato: se llama apenas llega algo del ticket (al abrirlo, al llegar
  // el historial, el contexto de la persona o un mensaje en vivo), sin esperar el tic de 1 s.
  let tplKickTimer = null;
  function tplKickSoon() {
    if (tplKickTimer) return;
    tplKickTimer = setTimeout(() => {
      tplKickTimer = null;
      try {
        if (isDisabledInThisTab) return;
        const sel = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
        if (!sel) return;
        const f = shyEnsureForm(sel);
        if (!f) return;
        tplCache = { ticket: null, at: 0, key: null };
        tplAutoFill(f);
        shyRender();
      } catch (e) { }
    }, 40);
  }

  // Reconoce plantillas predeterminadas que hayan quedado almacenadas de otra
  // prueba / sesión con el mismo número de ticket. Solo considera un formato
  // generado EXACTAMENTE por la extensión; los cambios manuales se respetan.
  function tplIsKnownGeneratedText(f) {
    const current = String(f?.obs || '').trim();
    if (!current || !f?.ticketnum) return false;
    const name = tplGetName();
    return TPL_DEFS.some(({ key }) =>
      current === tplBuild(key, f.ticketnum, name).trim() || current === tplCompact(tplBuild(key, f.ticketnum, name)).trim()
    );
  }

  // Al entrar el ticket, reconoce el tipo (Servicio/Submotivo) y deja la plantilla
  // correspondiente DENTRO del editor. Respeta las ediciones manuales y evita
  // conservar un formato PEXT de una prueba anterior al abrir Reenvío de señal.
  // La vista previa solo muestra lo completado: sin líneas en blanco ni rótulos vacíos.
  // Cada línea aparece cuando se llena su campo.
  function tplCompact(text) {
    return String(text || '').split('\n').filter(line => line.trim() && !/^[^:\n]{2,45}:\s*$/.test(line)).join('\n');
  }

  function tplAutoFill(f) {
    if (!f || f.motivo === 'irrelevante' || f.obsEdited || f.state === 'closed' || f.state === 'closing') return;
    const isPreviousGenerated = tplIsKnownGeneratedText(f);
    if (String(f.obs || '').trim() && !f.obsAuto && !isPreviousGenerated) return;
    const name = tplGetName();
    const key = tplResolvedKey(f);
    if (!key) return;

    const text = tplCompact(tplBuild(key, f.ticketnum, name, (key.startsWith('pext_ftth_') || key === 'mantto') ? tplCollectText(f.ticketnum) : ''));
    if (text && text !== f.obs) {
      f.obs = text; f.obsAuto = true; f.obsDirty = true;
      shySaveDraft(f); f.updated = Date.now(); shySave();
    }
  }

  // Muestra el combo "Tipo de derivación" solo cuando el ticket es una derivación a PEXT
  function tplRenderPext(f) {
    const wrap = document.getElementById('tpl-pext-wrap');
    const sel = document.getElementById('tpl-pext-select');
    if (!wrap || !sel) return;
    const group = f ? tplDetect(f.ticketnum) : null;
    const isPext = Boolean(f && lcCanEditFields(f) && ['pext_ftth','pext_hfc','pext_?'].includes(group));
    wrap.style.display = isPext ? 'block' : 'none';
    if (!isPext) return;
    if (sel.dataset.group !== group) {
      sel.dataset.group = group;
      sel.innerHTML = '';
      const add = (parent, value, text) => {
        const o = document.createElement('option');
        o.value = value; o.textContent = text; parent.appendChild(o);
      };
      add(sel, '', 'Selecciona el tipo de derivación…');
      const single = tplPextOptions(group);
      if (single) single.forEach((o) => add(sel, o.key, o.label));
      else [['FTTH', TPL_PEXT.ftth], ['HFC', TPL_PEXT.hfc]].forEach(([n, list]) => {
        const g = document.createElement('optgroup'); g.label = n;
        list.forEach((o) => add(g, o.key, o.label));
        sel.appendChild(g);
      });
      const techEl = document.getElementById('tpl-pext-tech');
      if (techEl) techEl.textContent = group === 'pext_ftth' ? 'FTTH' : group === 'pext_hfc' ? 'HFC' : '';
    }
    if (document.activeElement !== sel) sel.value = f.pextType || '';
    if (sel.value !== (f.pextType || '')) sel.value = '';
  }

  // Autorizaciones: numeración independiente por asesor y fecha de Perú.
  // Para cambiar de equipo: importar respaldo de contadores o indicar cuántos
  // códigos se confirmaron hoy. No contiene datos de tickets ni de clientes.
  const AUTH_SEQUENCE_KEY = 'lc_auth_issued_v1'; // solo lectura para migración antigua
  const AUTH_DAILY_KEY = 'lc_auth_daily_counters_v2';
  const AUTH_REASONS = [
    'EQUIPO CON DAÑO FISICO', 'EQUIPO NO REGISTRA',
    'EQUIPO CON INTERMITENCIA', 'EQUIPO NO ENGANCHA',
    'CAMBIO A DOCSIS 3.0 A 3.1', 'SOT DE MANTO GENERADA'
  ];

  function authDailySlot(advisor = authAdvisorId(), day = authTodayPeru()) {
    return `${advisor.toUpperCase()}|${day}`;
  }
  function authDailyData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(AUTH_DAILY_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }
  function authWriteDaily(data) {
    localStorage.setItem(AUTH_DAILY_KEY, JSON.stringify(data));
  }
  function authReadSequence() {
    const saved = Number(authDailyData()[authDailySlot()] || 0);
    return Number.isSafeInteger(saved) && saved >= 0 ? saved : 0;
  }
  function authWriteSequence(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('Contador inválido');
    const data = authDailyData();
    data[authDailySlot()] = n;
    authWriteDaily(data);
  }
  function authIssuedNumber(f) {
    if (Number.isSafeInteger(f?.authSequenceNumber) && f.authSequenceNumber > 0) return f.authSequenceNumber;
    const match = String(f?.authCode || '').match(/^(\d+)(?=[A-Z])/);
    return match ? Number(match[1]) : null;
  }
  function authReleaseLatest(f) {
    const issued = authIssuedNumber(f);
    // Una anulación de días anteriores nunca altera la secuencia actual.
    if (!f?.authCode || !String(f.authCode).includes(authTodayPeru()) ||
        !Number.isSafeInteger(issued) || issued <= 0 || authReadSequence() !== issued) return false;
    for (const other of closureFormsByTicket.values()) {
      if (other !== f && !other.authVoided && authIssuedNumber(other) === issued &&
          String(other.authCode || '').includes(authTodayPeru())) return false;
    }
    try { authWriteSequence(issued - 1); return authReadSequence() === issued - 1; }
    catch (e) { return false; }
  }

  function authMigrateLegacy() {
    // Si se detectan códigos del día en tickets aún guardados, migra el máximo
    // al nuevo contador sin asumir que una secuencia antigua pertenece a hoy.
    const data = authDailyData(), slot = authDailySlot();
    if (Object.prototype.hasOwnProperty.call(data, slot)) return;
    let max = 0;
    const day = authTodayPeru(), advisor = authAdvisorId();
    for (const f of closureFormsByTicket.values()) {
      if (f.authCode && String(f.authCode).includes(advisor + day))
        max = Math.max(max, authIssuedNumber(f) || 0);
    }
    if (max > 0) { data[slot] = max; try { authWriteDaily(data); } catch (e) {} }
  }

  function authAdvisorId() {
    return advisorProfile.code;
  }

  function authTodayPeru() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric'
    }).formatToParts(new Date());
    const pick = (t) => parts.find((x) => x.type === t)?.value || '';
    return pick('day') + pick('month') + pick('year');
  }

  function authFormatCode(n) {
    return `${n}${authAdvisorId()}${authTodayPeru()}${n % 2 ? 'A' : 'B'}`;
  }

  function authBuildTemplate(code, removeMac, installMac, reason, isMantto = false, ticket = '') {
    const lines = [
      ...(ticket ? ['TICKET: ' + ticket] : []),
      'MESA MULTISKILL HITSS - CODIGO AUTORIZACION',
      'SE AUTORIZA CÓDIGO: ' + code,
      'SN/MAC A RETIRAR:', removeMac
    ];
    // Mantenimiento solo retira el equipo: no se solicita ni imprime instalación.
    if (!isMantto) lines.push('SN/MAC A INSTALAR:', installMac);
    lines.push('MOTIVO: ' + reason, 'REALIZADO POR: ' + tplGetName());
    return lines.join('\n').toLocaleUpperCase('es-PE');
  }

  function tplRenderAuth(f) {
    const wrap = document.getElementById('lc-auth-wrap');
    const modal = document.getElementById('lc-auth-modal');
    if (!wrap || !modal) return;
    const eligible = Boolean(f && ['reenvio', 'mantto'].includes(tplResolvedKey(f))); 
    wrap.style.display = eligible ? 'block' : 'none';
    const disabled = !eligible || f.state === 'closed' || f.state === 'closing';
    const openButton = document.getElementById('lc-auth-open');
    if (openButton) openButton.disabled = disabled;
    const restoreButton = document.getElementById('lc-auth-mantto-restore');
    const isMantto = eligible && tplResolvedKey(f) === 'mantto';
    if (restoreButton) {
      restoreButton.style.display = isMantto && f.authCode && !f.authVoided ? 'block' : 'none';
      restoreButton.disabled = disabled;
    }
    const installWrap = document.getElementById('lc-auth-install-wrap');
    if (installWrap) installWrap.style.display = isMantto ? 'none' : 'block';
    if (!eligible) {
      modal.style.display = 'none'; modal.dataset.ticket = '';
      const voidDialog = document.getElementById('lc-auth-void-dialog');
      if (voidDialog) { voidDialog.style.display = 'none'; voidDialog.dataset.ticket = ''; }
      return;
    }
    const voidDialog = document.getElementById('lc-auth-void-dialog');
    if (voidDialog && voidDialog.style.display !== 'none' && voidDialog.dataset.ticket !== String(f.ticketnum)) {
      voidDialog.style.display = 'none'; voidDialog.dataset.ticket = '';
    }
    const info = document.getElementById('lc-auth-info');
    const voidBtn = document.getElementById('lc-auth-void');
    if (voidBtn) voidBtn.style.display = f.authCode && !f.authVoided ? 'block' : 'none';
    if (info) {
      info.textContent = '';
      info.style.display = 'none';
    }
  }

  function lcMacFromRawText(raw) {
    const text = String(raw || '').toUpperCase();
    const m = text.match(/\bMAC\b[^0-9A-Z\r\n]{0,6}((?:[0-9OA-F][:.\- ]?){11}[0-9OA-F])\b/);
    if (m) {
      const clean = m[1].replace(/O/g, '0').replace(/[^0-9A-F]/g, '');
      if (clean.length === 12) return clean;
    }
    // Sin la palabra MAC (foto completa): token suelto de 12 caracteres hex, con letras y dígitos.
    for (const tok of text.split(/[^0-9A-Z]+/)) {
      const c = tok.replace(/O/g, '0');
      if (c.length === 12 && /^[0-9A-F]{12}$/.test(c) && /\d/.test(c) && /[A-F]/.test(c)) return c;
    }
    return '';
  }
  function authIdentifier(raw) {
    let value = String(raw).trim().toUpperCase().replace(/^[\s:"']+|[\s"']+$/g,'');
    value = value.replace(/^(?:(?:D\s*-\s*)?S\s*[/.]?\s*N|SERIAL(?:\s+NUMBER)?|SERIE(?:\s+(?:ONT|REPETIDOR))?|C[M]?[\s-]*MAC|MAC|U\.?A\.?)[\s.:=#-]+/, '').replace(/^[\s:"']+|[\s"']+$/g, '');
    if (/^(?:[\dA-F]{2}[:-]){5}[\dA-F]{2}$|^(?:[\dA-F]{4}\.){2}[\dA-F]{4}$/.test(value)) return value.replace(/[:.-]/g,'');
    return /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value) ? value : '';
  }

  function authRepeaterModel(raw, type = '') {
    const id = authIdentifier(raw);
    if (/^ZTE[Y0][A-Z0-9-]{3,}$/.test(id)) return 'ZXHN H3601P';
    // Una serie Huawei también puede ser de una ONT: solo sugerir K562E-10 en un campo de repetidor.
    if (type === 'REPETIDOR' && /^(?:4[A-Z0-9]{6,22}|HWTC[A-Z0-9]{6,19})$/.test(id)) return 'K562E-10';
    return '';
  }

  function authShortRepeaterName(label) {
    return (/\bZXHN\s+H3601P\b/i.test(label) ? 'ZXHN H3601P' :
      /\bK562E-10\b/i.test(label) ? 'K562E-10' : String(label || ''));
  }

  function lcRepeaterFieldText(raw) {
    const value = String(raw || '').trim();
    const [series, ...suffix] = value.split(/\s+\/\s+/);
    const id = authIdentifier(series);
    if (!id) return value;
    const model = authRepeaterModel(id, 'REPETIDOR') || authShortRepeaterName(suffix.join(' / '));
    return model ? id + ' / ' + model : value;
  }

  function formattedCableMac(raw) {
    const id = authIdentifier(raw);
    return /^[A-F0-9]{12}$/.test(id) ? id.match(/../g).join(':') : '';
  }

  // Tabla OUI -> [modelos, offset MTA, offset WAN] (portada de pa_la_chamba.py)
  const EMTA_OUI_TABLE = {
      "0015A4": [["TM608G"], 1, 2],
      "0015CE": [["TM602G"], 1, 2],
      "001CFB": [["SBV5322"], 2, 4],
      "001DCD": [["TM608G"], 1, 2],
      "001DD0": [["WTM652G"], 1, 2],
      "001DD2": [["WTM652G"], 1, 2],
      "001DD4": [["WTM652G"], 1, 2],
      "001E46": [["SBV5322"], 2, 4],
      "0071CC": [["DVW325B"], 2, 1],
      "083E0C": [["TG862G"], 1, 2],
      "08A7C0": [["CGA2121"], 1, 2],
      "105F49": [["DPC2425R2", "DPQ3925"], 2, 4],
      "109397": [["TG2482AL"], 1, 2],
      "10A793": [["CGA2121"], 1, 2],
      "10C25A": [["CGA2121"], 1, 2],
      "10E177": [["TG3442A"], 1, 2],
      "14ABF0": [["TG862G"], 1, 2],
      "14CFE2": [["TG862G"], 1, 2],
      "184859": [["Infinity601"], 1, 3],
      "189C27": [["TG2482AL"], 1, 2],
      "1C3E84": [["DVW325B"], 2, 1],
      "1C937C": [["TG3442A"], 1, 2],
      "1C9ECC": [["CGA4233CLP2"], 1, 2],
      "207355": [["TG862G"], 1, 2],
      "20B82B": [["FAST3890V3"], 3, 2],
      "24767D": [["DPC2425R2", "DPQ2425"], 2, 4],
      "2C79D7": [["FAST3890V3"], 3, 2],
      "302478": [["FAST3686"], 3, 2],
      "3093BC": [["FAST3686V2.2"], 3, 2],
      "345D9E": [["FAST3686V2.2"], 3, 2],
      "34BDFA": [["DPC2425R2", "DPQ3925"], 2, 4],
      "383FB3": [["CGA2121"], 1, 2],
      "384C90": [["TG862G"], 1, 2],
      "3C0461": [["TG2482AL"], 1, 2],
      "3C585D": [["FAST3686V2.2"], 3, 2],
      "407009": [["TG862G"], 1, 2],
      "4075C3": [["CGA2121"], 1, 2],
      "441C12": [["CGA2121"], 1, 2],
      "445829": [["DPQ2425"], 2, 4],
      "44D454": [["FAST3686V2.2"], 3, 2],
      "481D70": [["DPQ3925", "DPC3928S"], 2, 4],
      "482952": [["FAST3890V3"], 3, 2],
      "484BD4": [["CGA2121"], 1, 2],
      "4883C7": [["FAST3284"], 3, 2],
      "4C1265": [["TG2482AL"], 1, 2],
      "4C195D": [["FAST3890V3"], 3, 2],
      "503955": [["DPC2425R2"], 2, 4],
      "506F0C": [["FAST3686V2.2"], 3, 2],
      "509551": [["TG2482AL"], 1, 2],
      "50A5DC": [["TG2482AL"], 1, 2],
      "5447CC": [["FAST3686V2.2"], 3, 2],
      "582FF7": [["FAST3686V2.2"], 3, 2],
      "589043": [["FAST3686"], 3, 2],
      "5C571A": [["WTM652G"], 1, 2],
      "5C7695": [["CGA2121"], 1, 2],
      "5CAC4C": [["U10C022"], 2, 4],
      "5CB13E": [["FAST3686V2.2"], 3, 2],
      "601971": [["TG862G", "TG1662G"], 1, 2],
      "602AD0": [["DPQ2425"], 2, 4],
      "64FD96": [["FAST3686V2.2"], 3, 2],
      "65FD96": [["FAST3686V2.2"], 3, 2],
      "6CBAB8": [["FAST3686V2.2"], 3, 2],
      "700B01": [["FAST3686V2.2"], 3, 2],
      "704FB8": [["TG2482AL"], 1, 2],
      "705A9E": [["TC7300", "DPC3940L"], 1, 2],
      "74547D": [["DPC3928S"], 2, 4],
      "748A0D": [["TG2482AL"], 1, 2],
      "786559": [["FAST3686"], 3, 2],
      "78719C": [["TG862A"], 1, 2],
      "7C1689": [["FAST3890V3"], 3, 2],
      "7CBFB1": [["SVG2501"], 2, 4],
      "80D04A": [["CGA2121"], 1, 2],
      "8417EF": [["CGA2121"], 1, 2],
      "848DC7": [["DPC3928S"], 2, 4],
      "8871B1": [["TG2482AL"], 1, 2],
      "889E68": [["CGA2121"], 1, 2],
      "8C09F4": [["TG862A"], 1, 2],
      "8C61A3": [["TG2482AL"], 1, 2],
      "8C6A8D": [["CGA2121"], 1, 2],
      "8C763F": [["TG3442A"], 1, 2],
      "8CFDDE": [["FAST3686V2.2"], 3, 2],
      "901ACA": [["TG2482AL"], 1, 2],
      "904CE5": [["U10C034"], 2, 4],
      "906EBB": [["U10C022"], 2, 4],
      "90C792": [["TG2482AL"], 1, 2],
      "948FCF": [["TG2482AL"], 1, 2],
      "94E8C5": [["TG862A"], 1, 2],
      "981E19": [["FAST3686V2.2"], 3, 2],
      "986B3D": [["TG862G"], 1, 2],
      "989D5D": [["CGA2121"], 1, 2],
      "9CC8FC": [["TG2482AL"], 1, 2],
      "A039EE": [["FAST3686V2.2"], 3, 2],
      "A08E78": [["FAST3686"], 3, 2],
      "A0FF70": [["CGA2121"], 1, 2],
      "A41588": [["TG862G"], 1, 2],
      "A47AA4": [["SVG2501"], 2, 4],
      "A811FC": [["TG2482AL"], 1, 2],
      "A86ABB": [["FAST3686V2.2"], 3, 2],
      "A8705D": [["TG3442A"], 1, 2],
      "AC3B77": [["FAST3686V2.2"], 3, 2],
      "AC4CA5": [["CGA2121"], 1, 2],
      "ACB313": [["TG862A"], 1, 2],
      "ACDB48": [["TG3442A"], 1, 2],
      "ACEC80": [["TG862G"], 1, 2],
      "B0B28F": [["FAST3284"], 3, 2],
      "B0FC88": [["FAST3686V2.2"], 3, 2],
      "B85E71": [["CGA2121"], 1, 2],
      "B8A535": [["CGA2121"], 1, 2],
      "BCCAB5": [["TG862G"], 1, 2],
      "BCD165": [["DPC3928S"], 2, 4],
      "C03C04": [["FAST3686"], 3, 2],
      "C09435": [["TG3442A"], 1, 2],
      "C0CB38": [["U10C022"], 2, 4],
      "C1689C": [["FAST3686V2.2"], 3, 2],
      "C4EB41": [["FAST3890V3"], 3, 2],
      "C83FB4": [["TG862G", "TG1672G"], 1, 2],
      "C863FC": [["TG2482AL"], 1, 2],
      "C8FB26": [["DPC2425R2"], 2, 4],
      "CC00F1": [["FAST3890V3"], 3, 2],
      "CC0DEC": [["DPQ3925"], 2, 4],
      "D05794": [["FAST3686V2.2"], 3, 2],
      "D06EDE": [["FAST3890V3"], 3, 2],
      "D0CF0E": [["FAST3890V3"], 3, 2],
      "D40598": [["TM608G", "TG862A"], 1, 2],
      "D43FCB": [["TG2482AL"], 1, 2],
      "D46C6D": [["TG3442A"], 1, 2],
      "D4AB82": [["TG2482AL"], 1, 2],
      "D4E2CB": [["CGA2121"], 1, 2],
      "D833B7": [["FAST3686V2.2"], 3, 2],
      "E448C7": [["DPC2425R2", "DPQ2425"], 2, 4],
      "E4BFFA": [["CGA2121"], 1, 2],
      "E4C0E2": [["FAST3890V3"], 3, 2],
      "E83EFC": [["TG862G"], 1, 2],
      "E8ADA6": [["FAST3686V2.2"], 3, 2],
      "E8D2FF": [["FAST3890V3"], 3, 2],
      "E8ED05": [["TG862G"], 1, 2],
      "ECA81F": [["CGA2121"], 1, 2],
      "ECA940": [["TG2482AL"], 1, 2],
      "ECBEDD": [["FAST3890V3"], 3, 2],
      "F07BCB": [["U10C022"], 2, 4],
      "F0AF85": [["TG2482AL"], 1, 2],
      "F44B2A": [["DPC3928S", "DPC3940L"], 2, 4],
      "F45FD4": [["DPQ2425"], 2, 4],
      "F4B7E2": [["DVW325B"], 2, 1],
      "F8084F": [["FAST3890V3"], 3, 2],
      "F8790A": [["TG3442A"], 1, 2],
      "F8AB05": [["FAST3284"], 3, 2],
      "F8D2AC": [["CGA2121"], 1, 2],
      "F8F532": [["TG2482AL"], 1, 2],
      "FC528D": [["TC7300"], 1, 2],
      "FCAE34": [["TG2482AL"], 1, 2],
  };

  function initMacConverter(catalog) {
    const panel = document.getElementById('lc-mac-panel');
    const toggle = document.getElementById('lc-mac-toggle');
    const input = panel.querySelector('input');
    const status = panel.querySelector('[role="status"]');
    const rows = [...panel.querySelectorAll('.lc-mac-row')];
    const handle = panel.querySelector('header');
    let position;
    let drag;
    function place(x, y) {
      position = {
        x: Math.max(0, Math.min(x, innerWidth - panel.offsetWidth)),
        y: Math.max(0, Math.min(y, innerHeight - panel.offsetHeight))
      };
      panel.style.left = position.x + 'px';
      panel.style.top = position.y + 'px';
    }
    function show(open) {
      if (open) {
        panel.showPopover();
        const anchor = (toggle.closest('.lc-tool-row') || toggle).getBoundingClientRect();
        place(position?.x ?? anchor.left - panel.offsetWidth - 8, position?.y ?? anchor.top);
      } else {
        panel.hidePopover();
      }
      toggle.setAttribute('aria-expanded', String(open));
      (open ? input : toggle).focus();
    }
    toggle.onclick = () => show(!panel.matches(':popover-open'));
    handle.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary || event.target.closest('button')) return;
      drag = { id: event.pointerId, x: event.clientX - position.x, y: event.clientY - position.y };
      handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove = event => {
      if (drag?.id === event.pointerId) place(event.clientX - drag.x, event.clientY - drag.y);
    };
    handle.onlostpointercapture = () => { drag = null; };
    window.addEventListener('resize', () => {
      if (position && panel.matches(':popover-open')) place(position.x, position.y);
    });
    panel.onkeydown = event => {
      if (event.key === 'Escape') { event.stopPropagation(); show(false); }
    };
    panel.querySelector('[data-close]').onclick = () => show(false);
    function render(values = []) {
      rows.forEach((row, i) => {
        row.querySelector('input').value = values[i] || '';
        row.querySelector('button').disabled = !values[i];
      });
      status.textContent = '';
    }
    rows.forEach(row => {
      row.querySelector('button').onclick = async () => {
        const field = row.querySelector('input');
        try {
          await navigator.clipboard.writeText(field.value);
          status.textContent = field.getAttribute('aria-label') + ' copiado';
        } catch {
          field.select();
          status.textContent = 'Presiona Ctrl+C para copiar';
        }
      };
    });
    input.oninput = () => render();
    panel.querySelector('[data-clear]').onclick = () => { input.value = ''; render(); input.focus(); };
    panel.onsubmit = event => {
      event.preventDefault();
      const mac = formattedCableMac(input.value);
      if (!mac) { render(); status.textContent = 'Ingresa una C MAC de 12 caracteres hexadecimales'; return; }
      const hex = mac.replace(/:/g, '');
      const entry = EMTA_OUI_TABLE[hex.slice(0, 6)];
      const model = entry ? entry[0].join(' / ') + ' CM' : 'NO EN LISTA';
      function offset(n) {
        const value = (BigInt('0x' + hex) + BigInt(n)) & 0xffffffffffffn;
        return formattedCableMac(value.toString(16).padStart(12, '0'));
      }
      input.value = mac;
      render([mac, model, entry ? offset(entry[1]) : '', entry ? offset(entry[2]) : '']);
      if (!entry) status.textContent = 'OUI no está en la tabla: MTA y WAN no calculadas.';
    };
    render();
  }

  function lcSacNormalizeSerial(raw) {
    return authIdentifier(String(raw||'').replace(/^(?:SN|S\s*\/\s*N|SERIE)\s*[:#=.-]?\s*/i,'')).replace(/[^A-Z0-9]/g,'').slice(0,16);
  }
  function lcSacIsOntSerial(value) {
    return /^[45][A-Z0-9]{15}$/.test(value)||/^5A[A-F0-9]{13,14}$/.test(value);
  }

  // El CSS de la página SAC (table-layout: fixed; width: 100%...) aplasta las columnas en el espacio angosto
  // del Autocompletado. Estas reglas van después del CSS de SAC: la tabla toma el ancho de su contenido y el
  // contenedor se desplaza en horizontal. Si el CSS de SAC no se pudo traer, el resultado es el mismo.
  const LC_SAC_INLINE_FIX = 'table{table-layout:auto!important;width:max-content!important;min-width:100%!important;max-width:none!important}'
    + 'col,colgroup{width:auto!important}'
    + 'th{width:auto!important;white-space:nowrap!important}'
    + 'td{width:auto!important;min-width:64px!important;max-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}';

  function lcSacTableView(host, html, css) {
    const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
    shadow.replaceChildren();
    // Estilos en línea del contenedor: ganan al CSS de la página. El scroll es horizontal y la tabla conserva su ancho.
    host.style.cssText='display:block;width:100%;max-width:100%;min-width:0;overflow-x:auto;overflow-y:visible;';
    const style=document.createElement('style');style.textContent=css;
    const fix=document.createElement('style');fix.textContent=LC_SAC_INLINE_FIX;
    const box=document.createElement('div');box.style.cssText='display:block;width:max-content;min-width:100%;';
    const tpl=document.createElement('template');tpl.innerHTML=html;
    box.append(tpl.content);
    shadow.append(style,fix,box);
    for(const tr of shadow.querySelectorAll('tbody tr')){
      const failed=/FAILED|FALLIDO|ERROR/i.test(tr.textContent);
      for(const img of tr.querySelectorAll('img')){
        const hint=(img.alt+' '+img.title+' '+img.src);
        const red=/fail|fall|error|rojo/i.test(hint)||(!/succ|exit|green|verde/i.test(hint)&&failed);
        const path=red?'assets/status-light-red16.png':'assets/status-light-green16.png';
        img.src=getAssetUrl(path)||path;img.alt=red?'Fallido':'Exitoso';img.width=12;img.height=12;
        img.style.cssText='display:inline-block;vertical-align:middle;margin:0 2px 0 0;width:12px;height:12px';
      }
    }
  }

  function lcInitInlineSac(details, serial) {
    const summary=document.createElement('summary');summary.textContent='Historial SAC';
    const output=document.createElement('div');output.className='lc-inline-sac-output';output.textContent='Despliega para consultar el historial de esta ONT.';
    details.append(summary,output);
    let lastSerial='',sequence=0;
    const run=async()=>{
      const value=lcSacNormalizeSerial(serial.value);
      if(!lcSacIsOntSerial(value)){output.textContent='Ingresa o escanea una serie ONT válida (16 caracteres; algunas ZTE usan 15).';return;}
      if(lastSerial===value&&details.dataset.loaded==='true')return;
      lastSerial=value;details.dataset.loaded='loading';const current=++sequence;output.textContent='Consultando historial SAC…';
      let timer;
      const response=await Promise.race([
        chrome.runtime.sendMessage({action:'lcSacLookup',serial:value}).catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,status:'timeout'}),15000);})
      ]);clearTimeout(timer);
      if(current!==sequence)return;
      if(!response?.ok){details.dataset.loaded='false';output.textContent=({no_tab:'Abre SAC e inicia sesión en otra pestaña.',auth:'La sesión SAC no está activa.',unexpected:'No se pudo interpretar el historial de SAC.',timeout:'SAC tardó demasiado. Intenta de nuevo.'})[response?.status]||'Falló la consulta de SAC.';return;}
      const rows=Array.isArray(response.rows)?response.rows:[];
      if(!rows.length||typeof response.html!=='string'){output.textContent='Sin registros para esta serie.';details.dataset.loaded='true';return;}
      output.textContent='';output.style.display='block';output.style.maxHeight='140px';output.style.overflow='auto';
      const view=document.createElement('div');output.append(view);
      lcSacTableView(view,response.html,typeof response.css==='string'?response.css:'');
      details.dataset.loaded='true';
    };
    details.addEventListener('toggle',()=>{if(details.open)run();else ++sequence;});
    return {update(type){
      const valid=type.value==='ONT'&&lcSacIsOntSerial(lcSacNormalizeSerial(serial.value));
      details.hidden=!valid;
      const value=lcSacNormalizeSerial(serial.value);
      if(details.open&&valid&&value!==lastSerial)run();
      if(!valid){++sequence;lastSerial='';details.dataset.loaded='false';output.textContent='Despliega para consultar el historial de esta ONT.';}
    }};
  }

  function authEquipmentList(container, catalog, allowOcr = false, allowInlineSac = false) {
    const types = {
      EMTA: [...new Set(catalog.modelos.hfc.flatMap(x => x.split(' / ')))],
      ONT: catalog.modelos.ftth,
      'DECO IPTV': catalog.decos.iptv,
      'DECO HFC': catalog.decos.hfc,
      REPETIDOR: [...new Set(['ZXHN H3601P', 'K562E-10', ...(catalog.repetidores || []).map(authShortRepeaterName)])]
    };
    const rows = document.createElement('div');
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'lc-auth-equipment-add';
    add.textContent = container.dataset.addLabel || (container.id.endsWith('remove') ? '+ Agregar retiro' : '+ Agregar instalación');
    container.append(rows, add);
    // Presentación como en Plantillas: equipo principal con selector HFC/EMTA | FTTH/ONT y botones + Deco / + Repetidor.
    // Las filas son las mismas de siempre (serie, UA, tipo, modelo), así que el guardado y la lectura no cambian.
    const plantillas = container.dataset.layout === 'plantillas';
    let addRowForType = null;
    const tipBtns = []; // botones EMTA y ONT de la barra inferior
    // EMTA y ONT solo se ofrecen cuando no hay equipo activado ni Deco/Repetidor agregado.
    const syncTips = () => {
      const main = rows.firstElementChild;
      const picked = Boolean(main?.children[2]?.value);
      const extra = [...rows.children].slice(1).some(r => Boolean(r.children[2]?.value));
      if (main) main.hidden = !picked;
      for (const b of tipBtns) b.hidden = picked || extra;
    };
    // En la presentación de Plantillas una fila sin serie, UA ni modelo no cuenta: no sale en la plantilla ni se valida.
    const blankRow = row => plantillas && ![...row.children].slice(0,4).some(el => String(el.value || '').trim() && el !== row.children[2]);
    if (plantillas) {
      container.classList.add('lc-eq-plantillas');
      add.hidden = true;
      const bar = document.createElement('div');
      bar.className = 'lc-eq-addbar';
      // Las cuatro opciones van juntas: EMTA y ONT eligen el equipo activado; Deco y Repetidor agregan filas.
      const pickMain = value => {
        const main = rows.firstElementChild;
        const sel = main?.querySelector('select');
        if (!sel) return;
        sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
      for (const [label, value] of [['EMTA','EMTA'],['ONT','ONT']]) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'lc-eq-add'; b.textContent = label;
        b.onclick = () => pickMain(value);
        tipBtns.push(b); bar.append(b);
      }
      for (const [label, kind] of [['+ Deco','deco'],['+ Repetidor','repetidor']]) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'lc-eq-add'; b.textContent = label;
        b.onclick = () => addRowForType(kind);
        bar.append(b);
      }
      container.append(bar);
    }
    // Deco: serie que empieza con M = HFC (pide UA); cualquier otra serie = FTTH (IPTV).
    function decoKindFromSerial(id) {
      return /^M/.test(id) ? 'DECO HFC' : 'DECO IPTV';
    }
    function suggest(raw) {
      const id = authIdentifier(raw);
      const mac = id.replace(/[:.\s-]/g,'');
      const hit = /^[A-F0-9]{12}$/.test(mac) && catalog.ouiHfc[mac.slice(0,6)];
      if (hit) return ['EMTA',hit.split(' / ')];
      if (/^M[A-Z0-9-]*$/.test(id)) return ['DECO HFC', []];
      const repeater = authRepeaterModel(id);
      if (repeater) return ['REPETIDOR',[repeater]];
      if (/^ZTEATV/.test(id)) return ['DECO IPTV', ['B866V2','B866V2-H']];
      if (/^GZ/.test(id)) return ['DECO IPTV', ['SEI800AMXPE']];
      if (/^53/.test(id)) return ['ONT',['F@ST5670v2']];
      if (/^(?:ZTEG|5A)/.test(id)) return ['ONT',catalog.ontZte];
      if (/^(?:HWTC|48575443)/.test(id)) return ['ONT',catalog.ontHuawei];
      return ['',[]];
    }
    function addRow() {
      const row = document.createElement('div');
      row.className = 'lc-auth-equipment-row';
      row.innerHTML = '<input class="lc-auth-input" aria-label="Serie o MAC" placeholder="Serie o MAC" autocomplete="off" spellcheck="false"><select class="tpl-select" aria-label="Tipo de equipo"></select><select class="tpl-select" aria-label="Modelo del equipo"></select><button type="button" aria-label="Quitar este equipo">Quitar</button>';
      const [serial,type,model,remove] = row.children;
      const ua = document.createElement('input');
      ua.className = 'lc-auth-input';
      ua.placeholder = 'UA del deco HFC';
      ua.setAttribute('aria-label',ua.placeholder);
      serial.after(ua);
      const inlineSac=allowInlineSac?document.createElement('details'):null;
      if(inlineSac)inlineSac.className='lc-inline-sac';
      const inlineSacActions=inlineSac?lcInitInlineSac(inlineSac,serial):null;
      const syncRole = () => {
        if (!plantillas) return;
        // El desplegable de modelo aparece solo cuando ya se eligió EMTA/ONT (o Deco/Repetidor).
        model.hidden = !type.value;
        const first = rows.firstElementChild === row;
        row.dataset.role = first ? 'main' : type.value === 'REPETIDOR' ? 'repetidor' : type.value.startsWith('DECO') ? 'deco' : 'main';
        // Título del bloque: EMTA u ONT para el equipo activado; Deco o Repetidor para las demás filas.
        if (heading) heading.textContent = row.dataset.role === 'main' ? (type.value === 'ONT' ? 'ONT' : type.value === 'EMTA' ? 'EMTA' : 'Equipo activado') : row.dataset.role === 'deco' ? 'Deco' : 'Repetidor';
        if (row.dataset.role === 'main') {
          // Equipo activado: oculto hasta elegir EMTA u ONT. Al elegir uno, la barra oculta ambas opciones.
          const picked = Boolean(type.value);
          remove.style.display = picked ? 'block' : 'none';
        } else {
          row.hidden = false;
          remove.style.display = 'block';
        }
        syncTips();
      };
      let heading = null;
      if (plantillas) {
        heading = document.createElement('span'); heading.className = 'lc-eq-heading';
        row.append(heading);
      }
      function showDecoFields() {
        ua.hidden = type.value !== 'DECO HFC';
        serial.placeholder = type.value === 'DECO HFC' ? 'Serie del deco HFC' : 'Serie o MAC';
      }
      function clean(input) {
        const normalized = authIdentifier(input.value);
        if (normalized) input.value = normalized;
      }
      serial.onblur = () => {
        clean(serial);
        if (type.value === 'EMTA' || !type.value) serial.value = formattedCableMac(serial.value) || serial.value;
      };
      ua.onblur = () => clean(ua);
      type.add(new Option('Detectar tipo',''));
      Object.keys(types).forEach(k => type.add(new Option(k,k)));
      let pinned = false;
      function update() {
        let [detected,hits] = suggest(serial.value);
        const zte = authRepeaterModel(serial.value);
        const decoId = authIdentifier(serial.value);
        if (zte) {
          if (type.value !== 'REPETIDOR') pinned = false;
          type.value = 'REPETIDOR';
        } else if (type.value.startsWith('DECO') && decoId) {
          // En una fila de deco la serie manda, aunque el tipo se haya elegido a mano (+ Deco o fichas).
          const kind = decoKindFromSerial(decoId);
          if (kind !== detected) hits = [];
          detected = kind;
          type.value = kind;
        } else if (!pinned) {
          type.value = detected;
        }
        showDecoFields();
        const options = types[type.value] || [];
        const previousModel = model.value;
        const repeater = type.value === 'REPETIDOR' ? authRepeaterModel(serial.value, type.value) : '';
        model.replaceChildren(new Option('Elegir modelo',''));
        options.forEach(k => model.add(new Option(k,k)));
        model.add(new Option('Modelo sin identificar','SIN IDENTIFICAR'));
        if (repeater) model.value = repeater;
        else if (type.value === 'REPETIDOR' && options.includes(previousModel)) model.value = previousModel;
        else if (detected === type.value && hits.length === 1) model.value = hits[0];
        if (detected === type.value && hits.length > 1) model.options[0].text = 'Posibles: '+hits.join(' / ');
        inlineSacActions?.update(type);
        row.lcSyncChips?.();
        syncRole();
      }
      serial.oninput = () => {
        if (/^\s*U\.?A\.?\s*[:=#]/i.test(serial.value) && authIdentifier(serial.value)) {
          type.value = 'DECO HFC'; pinned = true;
          ua.value = authIdentifier(serial.value); serial.value = '';
        }
        const mac = formattedCableMac(serial.value);
        if (mac && (type.value === 'EMTA' || suggest(serial.value)[0] === 'EMTA')) serial.value = mac;
        else {
          const id = authIdentifier(serial.value);
          if (id && id !== serial.value.trim().toUpperCase()) serial.value = id;
        }
        update();
      };
      type.onchange = () => { pinned = !!type.value; update(); };
      remove.onclick = () => {
        // En Equipo activado, "Quitar" deja la fila sin elegir para volver a ver EMTA y ONT.
        if (plantillas && row.dataset.role === 'main') { type.value = ''; serial.value = ''; ua.value = ''; type.dispatchEvent(new Event('change', { bubbles: true })); return; }
        row.remove(); if (!rows.children.length) addRow(); syncTips();
      };
      if (allowOcr) {
        const scan=document.createElement('button');scan.type='button';scan.className='lc-template-ocr';scan.textContent='🎯';scan.setAttribute('aria-label','Escanear equipo');scan.setAttribute('aria-pressed','false');scan.title='Arrastra un recuadro sobre la etiqueta; Esc para cancelar';
        scan.onclick=()=>lcOpenOcr(serial,type.value==='EMTA'?'MAC':type.value?'Serie':'equipo',ua,scan);row.append(scan);
      }
      if(inlineSac)row.append(inlineSac);
      if (container.dataset.chips) {
        // Cambio de plan: el tipo se elige con un toque antes de escanear (así el escáner sabe si leer MAC o SN).
        type.style.display = 'none';
        const chips = document.createElement('div'); chips.className = 'lc-type-chips'; chips.setAttribute('role','group'); chips.setAttribute('aria-label','Tipo de equipo');
        for (const [label, value] of [['EMTA','EMTA'],['ONT','ONT'],['Deco','DECO'],['Repetidor','REPETIDOR']]) {
          const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.value = value;
          b.onclick = () => {
            let next = value;
            // Deco: el primer toque elige HD si ya hay un EMTA (si no, IPTV); otro toque cambia entre ambos.
            if (value === 'DECO') {
              const emta = [...container.parentElement.parentElement.querySelectorAll('.lc-auth-equipment-row')].some(r => r.children[2]?.value === 'EMTA');
              next = type.value === 'DECO HFC' ? 'DECO IPTV' : type.value === 'DECO IPTV' ? 'DECO HFC' : emta ? 'DECO HFC' : 'DECO IPTV';
            }
            type.value = next; type.dispatchEvent(new Event('change', { bubbles: true }));
          };
          chips.append(b);
        }
        row.lcSyncChips = () => {
          const deco = type.value.startsWith('DECO');
          for (const b of chips.children) {
            const on = b.dataset.value === type.value || (b.dataset.value === 'DECO' && deco);
            b.setAttribute('aria-pressed', String(on));
            if (b.dataset.value === 'DECO') b.textContent = type.value === 'DECO HFC' ? 'Deco HD' : type.value === 'DECO IPTV' ? 'Deco IPTV' : 'Deco';
          }
          // Sin tipo elegido solo se ven las cuatro opciones.
          row.classList.toggle('lc-unpicked', !type.value && !serial.value);
        };
        row.append(chips); row.lcSyncChips();
      }
      rows.append(row);
      update();
      return serial;
    }
    add.onclick = () => addRow().focus();
    addRowForType = kind => {
      const first = rows.firstElementChild?.children[2]?.value;
      const input = addRow();
      const select = input.closest('.lc-auth-equipment-row').children[2];
      select.value = kind === 'repetidor' ? 'REPETIDOR' : first === 'EMTA' ? 'DECO HFC' : 'DECO IPTV';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
    };
    for (const ev of ['keydown','keypress','keyup']) container.addEventListener(ev,e=>e.stopPropagation());
    return {
      reset() { rows.replaceChildren(); addRow(); },
      read(silent = false) {
        const lines = [];
        for (const row of rows.children) {
          if (blankRow(row)) continue;
          const [serial,ua,type,model] = row.children;
          const deco = type.value.startsWith('DECO');
          const idField = type.value === 'DECO HFC' ? ua : serial;
          const id = authIdentifier(idField.value);
          const repeatModel = authRepeaterModel(serial.value, type.value);
          const missing = !type.value ? type : !model.value && !repeatModel ? model : null;
          if (missing || !id) { if(silent)continue; (missing || idField).focus(); return ''; }
          if (deco) {
            const sn = authIdentifier(serial.value);
            if (type.value === 'DECO HFC' && !sn) { if(silent)continue; serial.focus(); return ''; }
            const parts = type.value === 'DECO HFC' ? [sn, id, model.value] : [sn,model.value];
            lines.push('DECO: '+parts.join(' / '));
          } else {
            lines.push(type.value+': '+(type.value === 'EMTA' ? formattedCableMac(id) || id : id)+' / '+(type.value === 'REPETIDOR' ? repeatModel || model.value : model.value));
          }
        }
        return lines.join('\n');
      },
      readPreview() {
        const currentRows=[...rows.children];
        return currentRows.filter(row=>!blankRow(row)&&(plantillas||currentRows.length>1||[...row.children].some(el=>String(el.value||'').trim()))).map(row=>{
          const [serial,ua,type,model]=row.children;
          const sn=authIdentifier(serial.value), uaValue=authIdentifier(ua.value), modelValue=model.value;
          const identifier=type.value==='EMTA'?formattedCableMac(sn)||sn:sn;
          const repeater=type.value==='REPETIDOR'?authRepeaterModel(serial.value,type.value):'';
          if(type.value==='DECO HFC')return `DECO: ${sn||'[serie pendiente]'} / ${uaValue||'[UA pendiente]'} / ${modelValue||'[modelo pendiente]'}`;
          if(type.value==='DECO IPTV')return `DECO: ${sn||'[serie pendiente]'} / ${modelValue||'[modelo pendiente]'}`;
          return `${type.value||'EQUIPO'}: ${identifier||'[serie/MAC pendiente]'} / ${repeater||modelValue||'[modelo pendiente]'}`;
        }).join('\n');
      }
    };
  }

  function authInit() {
    const get = (id) => document.getElementById(id);
    const profileForm = get('lc-profile-editor-form');
    const advisor = get('lc-auth-advisor');
    const name = get('lc-asesor');
    const status = get('lc-profile-editor-status');
    function syncEditor(profile) {
      advisorProfile = profile;
      name.value = profile.name;
      advisor.value = profile.code;
      authMigrateLegacy();
      authRefreshCounters();
      authUpdatePreview();
      tplKickSoon();
    }
    if (profileForm) {
      name.value = advisorProfile.name;
      advisor.value = advisorProfile.code;
      for (const type of ['keydown','keyup','keypress']) profileForm.addEventListener(type, event=>event.stopPropagation());
      profileForm.addEventListener('input', () => { status.hidden = true; });
      profileForm.addEventListener('submit', event => {
        event.preventDefault(); event.stopPropagation();
        const profile = parseAdvisorProfile({name:name.value,code:advisor.value});
        status.hidden = false;
        if (!profile || !/^E[A-Z0-9]{1,23}$/.test(profile.code)) {
          status.textContent = 'Ingresa tu nombre y una cuenta E válida.';
          return;
        }
        try {
          localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
          syncEditor(profile);
          status.textContent = 'Perfil guardado.';
        } catch {
          status.textContent = 'No se pudo guardar el perfil.';
        }
      });
      window.addEventListener('storage', event => {
        if (event.key !== PROFILE_KEY) return;
        const saved = readAdvisorProfile();
        if (saved) syncEditor(saved);
      });
    }
    authMigrateLegacy();
    const counterPanel = get('lc-auth-counter-panel');
    get('lc-auth-counter-toggle')?.addEventListener('click', () => {
      counterPanel.style.display = counterPanel.style.display === 'none' ? 'block' : 'none';
      get('lc-auth-counter-toggle').setAttribute('aria-expanded', String(counterPanel.style.display !== 'none'));
      const resetConfirm = get('lc-auth-counter-reset-confirm');
      if (resetConfirm) resetConfirm.style.display = 'none';
      authRefreshCounters();
    });
    const resetConfirm = get('lc-auth-counter-reset-confirm');
    const hideResetConfirm = () => { if (resetConfirm) resetConfirm.style.display = 'none'; };
    get('lc-auth-counter-reset')?.addEventListener('click', () => {
      if (resetConfirm) resetConfirm.style.display = 'block';
    });
    get('lc-auth-counter-reset-cancel')?.addEventListener('click', hideResetConfirm);
    get('lc-auth-counter-reset-accept')?.addEventListener('click', () => {
      try { authWriteSequence(0); }
      catch (e) { showToast('No se pudo reiniciar el contador', 'warning'); return; }
      authRefreshCounters(); authUpdatePreview(); hideResetConfirm();
      showToast('Contador diario reiniciado. Próximo código: 1', 'info');
    });
    get('lc-auth-counter-save')?.addEventListener('click', () => {
      const input = get('lc-auth-counter-used');
      const used = Number(input.value);
      if (!/^\d+$/.test(input.value.trim()) || !Number.isSafeInteger(used) || used > 1000000000) {
        showToast('Indica una cantidad válida de códigos usados hoy', 'warning'); return;
      }
      const previousCount = authReadSequence();
      // Ajuste manual explícito: permite aumentar y disminuir la secuencia diaria.
      // El asesor debe verificar que los números recuperados no se hayan comunicado.
      try { authWriteSequence(used); }
      catch (e) { showToast('No se pudo guardar el contador', 'warning'); return; }
      authRefreshCounters(); authUpdatePreview();
      showToast(used < previousCount
        ? `Contador reducido a ${used}; próximo código ${used + 1}. Verifica que no se haya utilizado antes.`
        : `Contador del día: ${used}; el próximo será ${used + 1}`,
        used < previousCount ? 'warning' : 'info');
    });
    function authRefreshCounters() {
      const today = get('lc-auth-counter-day');
      const used = get('lc-auth-counter-used');
      if (today) today.textContent = `${authTodayPeru().slice(0,2)}/${authTodayPeru().slice(2,4)}/${authTodayPeru().slice(4)} · ${authAdvisorId()}`;
      if (used) used.value = String(authReadSequence());
    }
    authRefreshCounters();
    const reason = get('lc-auth-reason');
    if (reason) {
      AUTH_REASONS.forEach((value) => {
        const o = document.createElement('option'); o.value = value; o.textContent = value; reason.appendChild(o);
      });
      const other = document.createElement('option'); other.value = 'OTHER';
      other.textContent = 'Otro / Agregar motivo manualmente…'; reason.appendChild(other);
      reason.addEventListener('change', () => {
        get('lc-auth-other-wrap').style.display = reason.value === 'OTHER' ? 'block' : 'none';
      });
    }
    const current = () => {
      const id = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
      return id ? shyEnsureForm(id) : null;
    };
    const catalog = {"modelos": {"hfc": ["CGA2121 CM", "F@ST3686 CM", "FAST3686V2.2 CM", "FAST3890V3 CM", "Infinity601 CM", "TG2482AL CM", "TG3442A CM", "CGA4233CLP2 CM", "TC7300 / DPC3940L", "TC7300", "DPC3940L", "TG862A", "TG862G", "TG1662G / TG862G", "TG1672G / TG862G", "DPC3928S", "DPQ3925"], "ftth": ["HG8145V5", "F6600PV9.0.12", "F680V6.0.08", "HG8145X6-10", "HG8145X6-13", "HG8245W5-6T", "F@ST5670v2"]}, "ouiHfc": {"109397": "TG2482AL CM", "184859": "Infinity601 CM", "207355": "TG862G", "302478": "F@ST3686 CM", "407009": "TG862G", "482952": "FAST3890V3 CM", "509551": "TG2482AL CM", "589043": "F@ST3686 CM", "601971": "TG1662G / TG862G", "786559": "F@ST3686 CM", "CC00F1": "FAST3890V3 CM", "D0CF0E": "FAST3890V3 CM", "20B82B": "FAST3890V3 CM", "7C1689": "FAST3890V3 CM", "4C195D": "FAST3890V3 CM", "E4C0E2": "FAST3890V3 CM", "C4EB41": "FAST3890V3 CM", "E8D2FF": "FAST3890V3 CM", "ECBEDD": "FAST3890V3 CM", "F8084F": "FAST3890V3 CM", "D06EDE": "FAST3890V3 CM", "2C79D7": "FAST3890V3 CM", "65FD96": "FAST3686V2.2 CM", "3C585D": "FAST3686V2.2 CM", "B0FC88": "FAST3686V2.2 CM", "5447CC": "FAST3686V2.2 CM", "C03C04": "F@ST3686 CM", "506F0C": "FAST3686V2.2 CM", "345D9E": "FAST3686V2.2 CM", "C1689C": "FAST3686V2.2 CM", "D833B7": "FAST3686V2.2 CM", "64FD96": "FAST3686V2.2 CM", "8CFDDE": "FAST3686V2.2 CM", "44D454": "FAST3686V2.2 CM", "981E19": "FAST3686V2.2 CM", "3093BC": "FAST3686V2.2 CM", "582FF7": "FAST3686V2.2 CM", "E8ADA6": "FAST3686V2.2 CM", "700B01": "FAST3686V2.2 CM", "D05794": "FAST3686V2.2 CM", "5CB13E": "FAST3686V2.2 CM", "A86ABB": "FAST3686V2.2 CM", "6CBAB8": "FAST3686V2.2 CM", "A08E78": "F@ST3686 CM", "A039EE": "FAST3686V2.2 CM", "AC3B77": "FAST3686V2.2 CM", "AC4CA5": "CGA2121 CM", "F8D2AC": "CGA2121 CM", "D4E2CB": "CGA2121 CM", "B85E71": "CGA2121 CM", "B8A535": "CGA2121 CM", "10A793": "CGA2121 CM", "1C9ECC": "CGA4233CLP2 CM", "ECA81F": "CGA2121 CM", "8C6A8D": "CGA2121 CM", "4075C3": "CGA2121 CM", "989D5D": "CGA2121 CM", "484BD4": "CGA2121 CM", "E4BFFA": "CGA2121 CM", "08A7C0": "CGA2121 CM", "441C12": "CGA2121 CM", "8417EF": "CGA2121 CM", "5C7695": "CGA2121 CM", "10C25A": "CGA2121 CM", "80D04A": "CGA2121 CM", "383FB3": "CGA2121 CM", "889E68": "CGA2121 CM", "A0FF70": "CGA2121 CM", "705A9E": "TC7300 / DPC3940L", "FC528D": "TC7300", "F44B2A": "DPC3940L", "1C937C": "TG3442A CM", "8C763F": "TG3442A CM", "D46C6D": "TG3442A CM", "10E177": "TG3442A CM", "F8790A": "TG3442A CM", "C09435": "TG3442A CM", "ECA940": "TG2482AL CM", "A8705D": "TG3442A CM", "ACDB48": "TG3442A CM", "50A5DC": "TG2482AL CM", "189C27": "TG2482AL CM", "90C792": "TG2482AL CM", "8871B1": "TG2482AL CM", "901ACA": "TG2482AL CM", "9CC8FC": "TG2482AL CM", "FCAE34": "TG2482AL CM", "948FCF": "TG2482AL CM", "748A0D": "TG2482AL CM", "D43FCB": "TG2482AL CM", "C863FC": "TG2482AL CM", "F0AF85": "TG2482AL CM", "8C61A3": "TG2482AL CM", "D4AB82": "TG2482AL CM", "704FB8": "TG2482AL CM", "3C0461": "TG2482AL CM", "A811FC": "TG2482AL CM", "F8F532": "TG2482AL CM", "4C1265": "TG2482AL CM", "8C09F4": "TG862A", "C83FB4": "TG1672G / TG862G", "384C90": "TG862G", "ACEC80": "TG862G", "BCCAB5": "TG862G", "14ABF0": "TG862G", "E8ED05": "TG862G", "986B3D": "TG862G", "083E0C": "TG862G", "14CFE2": "TG862G", "E83EFC": "TG862G", "78719C": "TG862A", "94E8C5": "TG862A", "ACB313": "TG862A", "D40598": "TG862A", "481D70": "DPC3928S", "105F49": "DPQ3925"}, "decos": {"iptv": ["B866V2", "B866V2-H", "SEI800AMXPE", "VSB3918"], "hfc": ["DCX525", "DTA 101", "DCX700"]}, "ontHuawei": ["HG8145V5", "HG8145X6-10", "HG8145X6-13", "HG8245W5-6T"], "ontZte": ["F6600PV9.0.12", "F680V6.0.08"], "repetidores": ["ZXHN H3601P", "K562E-10"]};
    lcModes.catalog=catalog; lcModes.rendered='';
    initMacConverter(catalog);
    // Código de autorización: mismas cuatro opciones con icono que en Cambio de plan.
    get("lc-auth-remove").dataset.chips = get("lc-auth-install").dataset.chips = '1';
    const retire = authEquipmentList(get("lc-auth-remove"), catalog, true);
    const install = authEquipmentList(get("lc-auth-install"), catalog, true);
    get('lc-auth-open')?.addEventListener('click', () => {
      authMigrateLegacy();
      const f = current();
      if (!f || !['reenvio', 'mantto'].includes(tplResolvedKey(f)) || f.state === 'closed' || f.state === 'closing') return;
      const modal = get('lc-auth-modal');
      modal.dataset.ticket = f.ticketnum;
      retire.reset();
      install.reset();
      get('lc-auth-other').value = '';
      reason.value = AUTH_REASONS[0];
      get('lc-auth-other-wrap').style.display = 'none';
      modal.style.display = 'block';
      authUpdatePreview();
    });
    const cancel = () => { get('lc-auth-modal').style.display = 'none'; get('lc-auth-modal').dataset.ticket = ''; };
    get('lc-auth-cancel')?.addEventListener('click', cancel);
    ['lc-auth-other'].forEach((id) => {
      const el = get(id);
      if (!el) return;
      el.addEventListener('input', () => { el.value = el.value.toLocaleUpperCase('es-PE'); });
      ['keydown', 'keyup', 'keypress'].forEach((ev) => el.addEventListener(ev, (e) => e.stopPropagation()));
    });
    get('lc-auth-create')?.addEventListener('click', () => {
      const f = current(); const modal = get('lc-auth-modal');
      if (!f || String(f.ticketnum) !== modal.dataset.ticket || !['reenvio', 'mantto'].includes(tplResolvedKey(f))) return;
      if (f.state === 'closed' || f.state === 'closing') return;
      const removeMac = retire.read();
      const isMantto = tplResolvedKey(f) === 'mantto';
      const installMac = isMantto ? '' : install.read();
      const reasonText = (reason.value === 'OTHER' ? get('lc-auth-other').value : reason.value).trim().toUpperCase();
      if (!authAdvisorId() || !/^[A-Z0-9]+$/.test(authAdvisorId())) {
        showToast('Configura un código de asesor válido', 'warning'); return;
      }
      if (!removeMac || (!isMantto && !installMac) || !reasonText) {
        showToast('Completa serie/MAC, tipo y modelo de cada fila y el motivo', 'warning'); return;
      }
      // Mantto se autocompleta inicialmente. Resguardar ese borrador antes de
      // sustituirlo por autorización, para que se puedan usar ambas plantillas.
      if (f.obsEdited && f.obs.trim() && !window.confirm('¿Reemplazar el texto actual por la autorización?')) return;
      if (isMantto && !String(f.obs || '').includes('MESA MULTISKILL HITSS - CODIGO AUTORIZACION')) {
        f.manttoSavedText = f.obs || '';
      }
      // Confirmar consume la siguiente secuencia. Cancelar el formulario no consume nada.
      const next = authReadSequence() + 1;
      const code = authFormatCode(next);
      const template = authBuildTemplate(code, removeMac, installMac, reasonText, isMantto, f.ticketnum);
      try {
        authWriteSequence(next);
      } catch (e) { showToast('No se pudo guardar la secuencia; no se generó el código', 'warning'); return; }
      f.authCode = code; f.authVoided = false; f.authSequenceNumber = next; f.authReclaimed = false;
      if (isMantto) {
        // Mantto: mostrar AMBAS plantillas en el mismo recuadro.
        const manttoText = String(f.manttoSavedText || '').trim() ||
          tplBuild('mantto', f.ticketnum, tplGetName(), tplCollectText(f.ticketnum));
        f.obs = manttoText.trimEnd() + '\n\n' + template;
      } else {
        f.obs = template;
      }
      f.obsEdited = true; f.obsAuto = false; f.obsDirty = true;
      f.updated = Date.now(); shySave();
      cancel(); shyRender();
      showToast('Autorización preparada en el editor. Revisa antes de enviar.', 'info');
    });
    // Volver a la plantilla de mantenimiento en el MISMO recuadro de editor.
    get('lc-auth-mantto-restore')?.addEventListener('click', () => {
      const f = current();
      if (!f || tplResolvedKey(f) !== 'mantto' || f.state === 'closed' || f.state === 'closing') return;
      const previous = String(f.manttoSavedText || '').trim();
      f.obs = previous || tplBuild('mantto', f.ticketnum, tplGetName(), tplCollectText(f.ticketnum));
      f.obsEdited = true; f.obsAuto = false; f.obsDirty = true;
      f.updated = Date.now(); shySave(); shyRender();
    });
    // Confirmación en el propio panel de LUCARIO: no usar window.confirm.
    const voidDialog = get('lc-auth-void-dialog');
    const closeVoidDialog = () => {
      if (!voidDialog) return;
      voidDialog.style.display = 'none';
      voidDialog.dataset.ticket = '';
      voidDialog.dataset.code = '';
    };
    get('lc-auth-void')?.addEventListener('click', () => {
      const f = current();
      if (!f || !f.authCode || f.authVoided || !voidDialog) return;
      voidDialog.dataset.ticket = String(f.ticketnum);
      voidDialog.dataset.code = String(f.authCode);
      get('lc-auth-void-code').textContent = f.authCode;
      voidDialog.style.display = 'block';
    });
    get('lc-auth-void-cancel')?.addEventListener('click', closeVoidDialog);
    get('lc-auth-void-accept')?.addEventListener('click', () => {
      const f = current();
      if (!f || !f.authCode || f.authVoided ||
          String(f.ticketnum) !== voidDialog.dataset.ticket ||
          String(f.authCode) !== voidDialog.dataset.code) {
        closeVoidDialog(); return;
      }
      const reclaimed = authReleaseLatest(f);
      f.authVoided = true; f.authReclaimed = reclaimed; f.updated = Date.now();
      if (f.obs.includes(f.authCode)) {
        f.obs = ''; f.obsEdited = false; f.obsAuto = true; f.obsDirty = true;
      }
      closeVoidDialog();
      shySave(); shyRender();
      authUpdatePreview();
      showToast('Código anulado', 'warning');
    });
  }

  function authUpdatePreview() {
    const el = document.getElementById('lc-auth-next');
    if (el) el.textContent = authAdvisorId() ? authFormatCode(authReadSequence() + 1) : 'Configura el código de asesor';
  }

  function tplInit() {
    const pextSel = document.getElementById('tpl-pext-select');
    if (pextSel) {
      pextSel.addEventListener('change', () => {
        const tkt = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
        const f = tkt ? shyEnsureForm(tkt) : null;
        if (!f) return;
        if (f.state === 'closed' || f.state === 'closing') return;
        if(f.motivo==='irrelevante')return;
        const hasManual = f.obsEdited && String(f.obs || '').trim();
        if (pextSel.value && hasManual && !window.confirm('Ya editaste el texto. ¿Reemplazarlo por la plantilla elegida?')) {
          pextSel.value = f.pextType || '';
          return;
        }
        f.pextType = pextSel.value || null;
        if (pextSel.value) { f.obsEdited = false; f.obsAuto = true; }
        f.updated = Date.now(); shySave();
        tplCache = { ticket: null, at: 0, key: null };
        tplAutoFill(f);
        shyRender();
      });
    }
    const gear = document.getElementById('tpl-gear');
    const panel = document.getElementById('tpl-settings');
    const selKey = document.getElementById('tpl-set-key');
    const setTa = document.getElementById('tpl-set-text');
    if (gear && panel && selKey && setTa) {
      TPL_DEFS.forEach((d) => {
        const o = document.createElement('option');
        o.value = d.key; o.textContent = d.label;
        selKey.appendChild(o);
      });
      const load = () => { setTa.value = tplGetRaw(selKey.value).toLocaleUpperCase('es-PE'); shyAutoSize(setTa, true); };
      gear.addEventListener('click', () => {
        const open = panel.style.display === 'none';
        panel.style.display = open ? 'block' : 'none';
        gear.classList.toggle('on', open);
        if (open) load();
      });
      selKey.addEventListener('change', load);
      setTa.addEventListener('input', () => { normalizeTemplateEditor(setTa); shyAutoSize(setTa, true); });
      ['keydown', 'keyup', 'keypress'].forEach((ev) => setTa.addEventListener(ev, (e) => e.stopPropagation()));
      panel.querySelectorAll('.tpl-ins').forEach((b) => b.addEventListener('click', () => {
        const t = b.dataset.ins;
        const a = setTa.selectionStart == null ? setTa.value.length : setTa.selectionStart;
        const z = setTa.selectionEnd == null ? a : setTa.selectionEnd;
        setTa.value = (setTa.value.slice(0, a) + t + setTa.value.slice(z)).toLocaleUpperCase('es-PE');
        setTa.focus(); setTa.setSelectionRange(a + t.length, a + t.length);
        shyAutoSize(setTa, true);
      }));
      document.getElementById('tpl-set-save').addEventListener('click', () => {
        const k = selKey.value;
        const v = normalizeTemplateEditor(setTa).replace(/\s+$/, '');
        const c = tplLoadCustom();
        if (!v.trim() || v === TPL_DEFAULTS[k]) delete c[k]; else c[k] = v;
        tplSaveCustom(c);
        showToast('Plantilla guardada', 'info');
        tplKickSoon();
      });
      document.getElementById('tpl-set-reset').addEventListener('click', () => {
        const c = tplLoadCustom();
        delete c[selKey.value];
        tplSaveCustom(c);
        load();
        showToast('Plantilla restaurada', 'info');
        tplKickSoon();
      });
    }
  }

  // Inicia (o reinicia) la cuenta de 3 minutos de un ticket
  function shyStartTimer(f) {
    if (!f || f.state === 'closing' || f.state === 'closed') return;
    f.qStart = Date.now(); f.qSource = 'live'; f.stickyReply = false; f.notifiedDue = false;
    f.verifyTries = 0; f.verifyRetryAt = 0;
    f.state = 'waiting';
    f.updated = Date.now(); shySave(); shyRender();
  }

  function shyInit() {
    shyLoad();
    if (closurePanelRefreshTimer) clearInterval(closurePanelRefreshTimer);
    if (closureConversationScanTimer) clearInterval(closureConversationScanTimer);

    const $ = (id) => document.getElementById(id);
    const current = () => {
      const sel = reduxSelectedTicketNum || getCurrentTicketNumber() || null;
      return sel ? shyEnsureForm(sel) : null;
    };
    const touch = (f) => { f.updated = Date.now(); shySave(); shyRender(); };
    const pick = (id, key, value) => {
      const el = $(id); if (!el) return;
      el.addEventListener('click', () => {
        const f = current(); if (!f) return;
        f[key] = f[key] === value ? null : value;
        touch(f);
      });
    };
    // Una sola selección establece tanto el motivo como la clasificación.
    const pickClosure = (id, motivo, classification) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('click', () => {
        const f = current();
        if (!f || f.state === 'closing' || f.state === 'closed') return;
        f.defaultClosure = false;
        // Conservar siempre el borrador actual antes de cambiar de pestaña.
        // Pulsar de nuevo el estado activo no lo deselecciona ni pierde el texto.
        if (f.motivo === motivo) return;
        shySaveDraft(f);
        f.motivo = motivo;
        f.classification = classification;
        shyRestoreDraft(f, motivo);
        closurePendingConfirmation = null;
        touch(f);
      });
    };
    pickClosure('shy-completado', 'completado', 'efectivo');
    pickClosure('shy-irrelevante', 'irrelevante', 'no_efectivo');

    const ta = $('shy-obs');
    if (ta) {
      ta.addEventListener('input', () => {
        normalizeTemplateEditor(ta);
        const f = current(); if (!f) return;
        shyApplyTemplateClosure(f, ta.value);
        f.obs = ta.value; f.obsEdited = true; f.obsDirty = false;
        if (f.motivo === 'irrelevante') {
          const match = f.obs.match(/^MOTIVO\s*:\s*([^\r\n]*)/im);
          f.rejectionReason = match ? match[1].trim() : '';
        } f.obsEditedAt = Date.now(); shySaveDraft(f); f.updated = Date.now(); shySave();
        shyAutoSize(ta);
      });
      ['keydown', 'keyup', 'keypress'].forEach((ev) => ta.addEventListener(ev, (e) => e.stopPropagation()));
    }
    const reasonSel = $('lc-rejection-reason');
    const newWrap = $('lc-rejection-new-wrap');
    const newInput = $('lc-rejection-new');
    if (reasonSel) reasonSel.addEventListener('change', () => {
      const f = current(); if (!f || f.motivo !== 'irrelevante') return;
      if (reasonSel.value === '__other__') {
        if (newWrap) newWrap.style.display = 'flex';
        if (newInput) { newInput.value = ''; newInput.focus(); }
      } else {
        if (newWrap) newWrap.style.display = 'none';
        lcSetRejectionReason(f, reasonSel.value);
      }
    });
    const addReason = () => {
      const f = current(); if (!f || f.motivo !== 'irrelevante' || !newInput) return;
      const value = newInput.value.trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-PE').slice(0, 180);
      if (!value) { showToast('Escribe el motivo de rechazo', 'warning'); return; }
      const currentReasons = lcCustomReasons();
      if (!LC_REJECTION_DEFAULTS.includes(value) && !currentReasons.includes(value)) {
        currentReasons.push(value); lcSaveCustomReasons(currentReasons);
      }
      if (newWrap) newWrap.style.display = 'none';
      newInput.value = '';
      lcSetRejectionReason(f, value);
    };
    const addBtn = $('lc-rejection-add');
    if (addBtn) addBtn.addEventListener('click', addReason);
    if (newInput) {
      newInput.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); addReason(); }
      });
      ['keyup', 'keypress'].forEach(ev => newInput.addEventListener(ev, e => e.stopPropagation()));
    }
    const delReason = $('lc-rejection-delete');
    if (delReason) delReason.addEventListener('click', () => {
      const f = current(); if (!f || f.motivo !== 'irrelevante') return;
      const target = f.rejectionReason;
      if (!lcCustomReasons().includes(target)) return; // motivos predeterminados protegidos
      lcSaveCustomReasons(lcCustomReasons().filter(v => v !== target));
      lcSetRejectionReason(f, '');
    });
    const btnClose = $('shy-close');
    if (btnClose) btnClose.addEventListener('click', () => {
      const f = current(); if (!f || !shyIsComplete(f)) return;
      closurePendingConfirmation = { ticket: f.ticketnum, at: Date.now() };
      shyRender();
    });
    const btnYes = $('shy-confirm-yes');
    if (btnYes) btnYes.addEventListener('click', () => {
      const f = current();
      if (!f || !closurePendingConfirmation || closurePendingConfirmation.ticket !== f.ticketnum) return;
      closurePendingConfirmation = null;
      shyCloseTicket(f, false);
    });
    const btnNo = $('shy-confirm-no');
    if (btnNo) btnNo.addEventListener('click', () => { closurePendingConfirmation = null; shyRender(); });
    const btnCancel = $('shy-cancel');
    if (btnCancel) btnCancel.addEventListener('click', () => {
      const f = current(); if (!f) return;
      f.cancelled = !f.cancelled; touch(f);
    });

    ['shy-ticket', 'shy-sot'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('click', async () => {
        const v = el.dataset.copy;
        if (!v) return;
        const ok = await copyToClipboard(v);
        showToast(ok ? `Copiado: ${v}` : 'No se pudo copiar', ok ? 'info' : 'warning');
      });
    });
    const btnCopyTpl = $('shy-copy-tpl');
    if(btnCopyTpl)btnCopyTpl.addEventListener('click',e=>{if(!lcValidateTemplateFields()){e.preventDefault();e.stopImmediatePropagation();showToast('Completa los datos del equipo antes de copiar.','warning');}},true);
    if (btnCopyTpl) btnCopyTpl.addEventListener('click', async () => {
      const txt = normalizeTemplateEditor($('shy-obs')).trim();
      if (!txt) { showToast('No hay plantilla para copiar', 'warning'); return; }
      const ok = await copyToClipboard(txt);
      showToast(ok ? 'Plantilla copiada' : 'No se pudo copiar', ok ? 'info' : 'warning');
    });
    const btnSendTpl = $('shy-send-tpl');
    if(btnSendTpl)btnSendTpl.addEventListener('click',e=>{if(!lcValidateTemplateFields()){e.preventDefault();e.stopImmediatePropagation();showToast('Completa los datos del equipo antes de enviar.','warning');}},true);
    if (btnSendTpl) btnSendTpl.addEventListener('click', async () => {
      const f = current();
      if (!f) { showToast('Abre un chat primero', 'warning'); return; }
      if (f.state === 'closing' || f.state === 'closed') return;
      const txt = normalizeTemplateEditor($('shy-obs')).trim();
      if (!txt) { showToast('No hay plantilla para enviar', 'warning'); return; }
      btnSendTpl.disabled = true;
      try {
        const ticketAtStart = f.ticketnum;
        const tTpl = Date.now();
        const ok = await pasteAndSendSingleMessage(txt, null, true, true);
        console.info('[LUCARIO-TIEMPO] plantilla:', Date.now() - tTpl, 'ms · enviada:', Boolean(ok));
        if (!ok) { showToast('No se pudo enviar la plantilla', 'warning'); return; }
        // Tras la plantilla se envía también el aviso de 3 min, solo si se sigue en el mismo chat.
        const still = String(lcCurrentTicket()) === String(ticketAtStart) && f.state !== 'closing' && f.state !== 'closed';
        if (!still) { showToast('Plantilla enviada. Cambiaste de chat: el aviso de 3 min no se envió.', 'warning'); return; }
        const tAsk = Date.now();
        const asked = await pasteAndSendSingleMessage(CLOSURE_CONFIRMATION_PROMPT, null, true, true);
        console.info('[LUCARIO-TIEMPO] aviso 3 min:', Date.now() - tAsk, 'ms · enviado:', Boolean(asked));
        if (asked) shyStartTimer(f);
        showToast(asked ? 'Plantilla y aviso de 3 min enviados' : 'Plantilla enviada, pero falló el aviso de 3 min', asked ? 'info' : 'warning');
      } finally {
        btnSendTpl.disabled = false;
      }
    });

    // Plegar / mostrar el texto de la plantilla (se recuerda en este navegador).
    const previewToggle = $('lc-preview-toggle');
    if (previewToggle) {
      const setPreview = (off) => {
        previewToggle.setAttribute('aria-expanded', String(!off));
        const ta = $('shy-obs');
        if (ta) { ta.classList.toggle('lc-preview-off', off); if (!off) shyAutoSize(ta, true); }
      };
      setPreview(localStorage.getItem('lucario_preview_off') === 'true');
      previewToggle.addEventListener('click', () => {
        const off = previewToggle.getAttribute('aria-expanded') === 'true';
        localStorage.setItem('lucario_preview_off', String(off));
        setPreview(off);
      });
    }

    const btnAsk = $('shy-ask');
    if (btnAsk) btnAsk.addEventListener('click', async () => {
      const f = current();
      if (!f) { showToast('Abre un chat primero', 'warning'); return; }
      if (f.state === 'closing' || f.state === 'closed') return;
      btnAsk.disabled = true;
      try {
        const ticketAtStart = f.ticketnum;
        const ok = await pasteAndSendSingleMessage(CLOSURE_CONFIRMATION_PROMPT, null, true, true);
        if (ok && f.ticketnum === ticketAtStart) shyStartTimer(f);
        else showToast('No se pudo enviar el aviso', 'warning');
      } finally {
        btnAsk.disabled = false;
      }
    });

    tplInit();
    lcInitTools();
    authInit();

    closurePanelRefreshTimer = setInterval(shyUiTick, 400);
    closureConversationScanTimer = setInterval(shyScan, 1000);
    shyScan();
    shyRender();
  }

  function getAssetUrl(path) {
    try {
      return chrome.runtime.getURL(path);
    } catch (e) {
      return '';
    }
  }

  function initUI() {
    if (window.__lucarioContentRuntimeVersion === '2.6.16-lucario' && document.getElementById('lucario-container')) {
      return;
    }
    window.__lucarioContentRuntimeVersion = '2.6.16-lucario';

    const oldContainer = document.getElementById('lucario-container');
    if (oldContainer) oldContainer.remove();
    const oldPill = document.getElementById('lucario-disabled-pill');
    if (oldPill) oldPill.remove();

    const disabledPill = document.createElement('button');
    disabledPill.id = 'lucario-disabled-pill';
    disabledPill.className = 'lucario-disabled-pill';
    disabledPill.title = 'Activar en esta pestaña';
    disabledPill.innerHTML = `<img class="lc-pill-img" src="${getAssetUrl('assets/lucario_gafas.png')}" alt="">No activo`;
    disabledPill.style.display = 'none';
    disabledPill.addEventListener('click', () => setTabDisabledState(false));
    document.body.appendChild(disabledPill);

const container = document.createElement('div');
container.id = 'lucario-container';
container.className = `lucario-widget ${isMinimizedToCube ? 'lc-cube-mode' : ''}`;

container.classList.add('darkreader-ignore');
container.setAttribute('data-darkreader-ignore', '');

    container.style.display = 'block';

    container.style.setProperty('--sh-fondo', `url("${getAssetUrl('assets/fondo.jpg')}")`);
    const imgHappy = getAssetUrl('assets/lucario_gafas.png');
    const imgChibi = getAssetUrl('assets/lucario_icono.png');

    container.innerHTML = `
      <div class="lc-mini-cube" id="lc-mini-cube" title="LUCARIO - EXP (arrastra para mover)">
        <span id="lc-cube-dot" class="lc-cube-dot ${isScanningQueue ? 'active' : 'paused'}"></span>
        <img id="lc-cube-icon" class="lc-cube-icon" src="${imgHappy}" alt="">
      </div>

      <div class="lc-header" id="lc-drag-handle" title="Arrastra para mover">
        <div class="lc-title">
          <img class="lc-title-img" src="${imgChibi}" alt="">
          <span class="lc-title-text">LUCARIO - EXP</span>
        </div>
        <div class="lc-actions">
          <button id="lc-btn-greeting-pause" class="lc-btn-greeting-pause" type="button" aria-label="Pausar saludo automático" aria-pressed="false" title="Pausar saludo automático">⏸</button>
          <button id="lc-btn-disable-tab" class="lc-btn-disable-tab" title="Activo / No activo en esta pestaña">Activo</button>
          <button id="lc-btn-collapse" class="lc-btn-icon" title="Minimizar">–</button>
        </div>
      </div>

      <div class="lc-body" id="lc-body">
        <form id="lc-mac-panel" popover="manual" role="dialog" aria-labelledby="lc-mac-title">
          <header class="lc-header" title="Arrastra para mover">
            <span class="lc-title"><img class="lc-title-img" src="${imgChibi}" alt="" draggable="false"><strong id="lc-mac-title">Convertidor EMTA</strong></span>
            <button type="button" data-close aria-label="Cerrar convertidor" title="Cerrar">×</button>
          </header>
          <input class="lc-auth-input" aria-label="Ingresar C MAC" placeholder="Ej. 18485964A283" autocomplete="off">
          <div class="lc-mac-actions"><button type="submit" class="shy-btn shy-btn-send">Buscar</button> <button type="button" data-clear>Limpiar</button></div>
          ${['C MAC','MODELO','MTA MAC','WAN MAC'].map(label => `<div class="lc-mac-row"><label>${label}</label><input readonly aria-label="${label}"><button type="button" aria-label="Copiar ${label}" title="Copiar ${label}">📋</button></div>`).join('')}
          <small role="status"></small>
        </form>

        <form id="lc-sac-panel" popover="manual" role="dialog" aria-labelledby="lc-sac-title">
          <header class="lc-sac-handle" id="lc-sac-handle">
            <img class="lc-sac-emblem" src="${imgChibi}" alt="" draggable="false">
            <div class="lc-sac-heading"><small>Lucario EXP</small><strong id="lc-sac-title">Historial SAC</strong></div>
            <button type="button" id="lc-sac-close" aria-label="Cerrar SAC" title="Cerrar SAC">×</button>
          </header>
          <div class="lc-sac-body">
            <div class="lc-sac-note"><span>Solo consulta</span> No modifica la plantilla.</div>
            <p class="lc-sac-open-tip">Deja SAC abierto en otra pestaña o ventana de Edge.</p>
            <label for="lc-sac-serial">Serie de ONT</label>
            <input id="lc-sac-serial" class="lc-auth-input" placeholder="Escribe o pega la serie" autocomplete="off" spellcheck="false" maxlength="35" aria-describedby="lc-sac-status">
            <div class="lc-sac-search-actions"><button type="submit" id="lc-sac-search">Consultar</button><button type="button" id="lc-sac-clear">Limpiar</button></div>
            <button type="button" id="lc-sac-scan" class="lc-sac-scan">🎯 Escanear ONT</button>
            <p id="lc-sac-status" role="status">Introduce una serie ONT.</p>
            <div class="lc-sac-scroll" id="lc-sac-table-wrap" hidden><div id="lc-sac-view"></div></div>
          </div>
        </form>

        <nav class="lc-tool-row" aria-label="Herramientas de Lucario">
          <button type="button" class="lc-tool-btn" id="lc-auth-counter-toggle" title="Ajustar contador diario" aria-controls="lc-auth-counter-panel" aria-expanded="false">Códigos</button>
          <button type="button" id="lc-mac-toggle" class="lc-tool-btn" title="Convertidor EMTA" aria-label="Convertidor EMTA" aria-expanded="false" aria-controls="lc-mac-panel">EMTA</button>
          <button type="button" id="lc-sac-toggle" class="lc-tool-btn" title="Historial SAC" aria-controls="lc-sac-panel" aria-expanded="false">SAC</button>
        </nav>
        <div class="lc-auth-counter-panel" id="lc-auth-counter-panel" style="display:none;">
          <div class="lc-auth-heading">Secuencia de autorización</div>
          <details class="lc-profile-editor"><summary>Editar perfil de asesor</summary>
            <form id="lc-profile-editor-form">
              <div class="lc-asesor-row">
                <label class="lc-asesor-label" for="lc-asesor">Nombre</label>
                <input class="lc-asesor-input" id="lc-asesor" required maxlength="60" autocomplete="off">
              </div>
              <div class="lc-auth-advisor-row">
                <label class="lc-asesor-label" for="lc-auth-advisor">Cuenta E</label>
                <input class="lc-asesor-input" id="lc-auth-advisor" required maxlength="24" autocomplete="off" spellcheck="false">
              </div>
              <button class="shy-btn shy-btn-send" type="submit">Guardar perfil</button>
              <p role="status" aria-live="polite" id="lc-profile-editor-status" hidden></p>
            </form>
          </details>
          <div class="lc-auth-next" id="lc-auth-counter-day"></div>
          <label class="shy-label" for="lc-auth-counter-used">Códigos usados hoy</label>
          <div class="lc-auth-counter-controls">
            <input class="lc-auth-input" id="lc-auth-counter-used" type="number" min="0" step="1" inputmode="numeric" value="0">
            <button type="button" class="shy-btn shy-btn-send" id="lc-auth-counter-save">Guardar</button>
            <button type="button" class="shy-btn lc-auth-counter-reset" id="lc-auth-counter-reset" title="Volver al código 1">Reiniciar</button>
          </div>
          <div class="lc-auth-counter-reset-confirm" id="lc-auth-counter-reset-confirm" style="display:none;">
            <div class="lc-auth-counter-reset-title">¿Reiniciar la secuencia de hoy?</div>
            <div class="lc-auth-counter-reset-actions">
              <button type="button" class="shy-btn shy-btn-cancel" id="lc-auth-counter-reset-cancel">Cancelar</button>
              <button type="button" class="shy-btn lc-auth-counter-reset-accept" id="lc-auth-counter-reset-accept">Sí, reiniciar</button>
            </div>
          </div>
        </div>

        <div id="lc-casuistica-modal" class="lc-casuistica-modal" style="display: none;">
          <div id="lc-casuistica-text" class="lc-casuistica-text"></div>
          <div class="lc-casuistica-actions">
            <button id="lc-casuistica-confirm" class="lc-btn-confirm">Enviar</button>
            <button id="lc-casuistica-cancel" class="lc-btn-cancel">Omitir</button>
          </div>
        </div>

        <div class="shy-card" id="shy-card">
          <div class="shy-head"><span class="shy-title">Cierre</span><span class="shy-head-right"><span class="shy-ticket shy-copy" id="shy-ticket" title="Clic para copiar el ticket">—</span><span class="shy-ticket shy-copy shy-sot" id="shy-sot" title="Clic para copiar la SOT" style="display: none;"></span><button type="button" class="lc-gear" id="tpl-gear" title="Configurar plantillas">⚙</button></span></div>
          <div id="lc-toa-status" class="lc-toa-status" style="display:none"><span class="lc-toa-dot"></span><div class="lc-toa-lines"><div class="lc-toa-message">TOA: pendiente de consulta</div><div class="lc-toa-worktype"></div></div><button id="lc-toa-refresh" class="lc-toa-refresh" type="button" title="Volver a consultar la SOT en TOA">↻</button></div>
          <section id="lc-toa-equipment" aria-labelledby="lc-toa-equipment-title" hidden>
            <div class="lc-toa-equip-line"><h3 id="lc-toa-equipment-title">A instalar</h3>
              <div id="lc-toa-equipment-counts" hidden><span title="Router, ONT o EMTA">Router <strong>0</strong></span><span>Deco <strong>0</strong></span><span title="Repetidor / Mesh">Mesh <strong>0</strong></span></div>
            </div>
            <p id="lc-toa-equipment-status" role="status" hidden></p>
            <button type="button" id="lc-toa-equipment-prepare" class="lc-template-ocr" hidden>Preparar filas para instalar</button>
          </section>
          <div class="tpl-settings" id="tpl-settings" style="display: none;">
            <div class="shy-label">Editar plantilla</div>
            <select class="tpl-select" id="tpl-set-key"></select>
            <textarea class="shy-obs tpl-set-text" id="tpl-set-text" spellcheck="false"></textarea>
            <div class="tpl-set-hint">Escribe tu formato. <b>{TICKET}</b> y <b>{ASESOR}</b> se reemplazan solos.</div>
            <div class="tpl-set-chips">
              <button type="button" class="shy-opt tpl-ins" data-ins="{TICKET}">+ {TICKET}</button>
              <button type="button" class="shy-opt tpl-ins" data-ins="{ASESOR}">+ {ASESOR}</button>
            </div>
            <div class="tpl-set-actions">
              <button type="button" class="shy-btn tpl-btn-save" id="tpl-set-save">Guardar</button>
              <button type="button" class="shy-btn shy-btn-cancel" id="tpl-set-reset">Restaurar</button>
            </div>
          </div>
          <section id="lc-template-assist" hidden>
            <div id="lc-template-fallback-wrap"><label class="shy-label" for="lc-template-fallback">Plantilla / motivo</label><select class="tpl-select" id="lc-template-fallback"><option value="">Usar motivo detectado automáticamente</option></select><small class="lc-template-detected" id="lc-template-detected" aria-live="polite"></small></div>
            <div id="lc-template-fields" hidden></div>
          </section>

          <div class="tpl-pext" id="tpl-pext-wrap" style="display: none;">
            <div class="shy-label">Tipo de derivación <span id="tpl-pext-tech" class="tpl-pext-tech"></span></div>
            <select class="tpl-select" id="tpl-pext-select"></select>
          </div>
          <div class="lc-auth-wrap" id="lc-auth-wrap" style="display: none;">
            <button type="button" class="shy-btn lc-auth-trigger" id="lc-auth-open">Código de autorización</button>
            <button type="button" class="shy-btn lc-auth-mantto-restore" id="lc-auth-mantto-restore" style="display:none;">Solo plantilla SOT Mantto</button>
            <div class="lc-auth-status" id="lc-auth-info"></div>
            <div class="lc-auth-modal" id="lc-auth-modal" style="display: none;">
              <div class="lc-auth-heading">Generar código de autorización</div>
              <div class="lc-auth-next">Próximo código: <strong id="lc-auth-next">—</strong></div>
              <fieldset class="lc-auth-equipment-group"><legend>Equipos a retirar</legend><div id="lc-auth-remove"></div></fieldset>
              <div id="lc-auth-install-wrap">
                <fieldset class="lc-auth-equipment-group"><legend>Equipos a instalar</legend><div id="lc-auth-install"></div></fieldset>
              </div>
              <label class="shy-label" for="lc-auth-reason">Motivo</label>
              <select class="tpl-select" id="lc-auth-reason"></select>
              <div id="lc-auth-other-wrap" style="display:none;">
                <label class="shy-label" for="lc-auth-other">Otro motivo</label>
                <input id="lc-auth-other" class="lc-auth-input" type="text" placeholder="Escribir motivo" autocomplete="off" spellcheck="false">
              </div>
              <div class="lc-auth-actions">
                <button type="button" class="shy-btn shy-btn-cancel" id="lc-auth-cancel">Cancelar</button>
                <button type="button" class="shy-btn shy-btn-send" id="lc-auth-create">Generar plantilla</button>
              </div>
              <div class="lc-auth-note">Cancelar no consume un código.</div>
            </div>
            <button type="button" class="lc-auth-void" id="lc-auth-void">Anular último código del ticket</button>
            <div class="lc-auth-void-dialog" id="lc-auth-void-dialog" style="display: none;" role="group" aria-labelledby="lc-auth-void-title">
              <div class="lc-auth-void-title" id="lc-auth-void-title">Confirmar anulación</div>
              <div class="lc-auth-void-message">¿Deseas anular el código <strong id="lc-auth-void-code"></strong>?</div>
              <div class="lc-auth-actions">
                <button type="button" class="shy-btn shy-btn-cancel" id="lc-auth-void-cancel">Cancelar</button>
                <button type="button" class="shy-btn lc-auth-void-accept" id="lc-auth-void-accept">Anular código</button>
              </div>
            </div>
          </div>
          <div class="shy-label">Tipo de cierre</div>
          <div class="shy-group">
            <button class="shy-opt" id="shy-completado">Completado</button>
            <button class="shy-opt" id="shy-irrelevante">Irrelevante</button>
          </div>
          <div id="lc-rejection-wrap" class="lc-rejection-wrap" style="display:none">
            <label for="lc-rejection-reason">Motivo de rechazo</label>
            <div class="lc-rejection-row">
              <select id="lc-rejection-reason" aria-label="Motivo de rechazo"></select>
              <button type="button" id="lc-rejection-delete" class="lc-rejection-delete" style="display:none" title="Eliminar motivo personalizado" aria-label="Eliminar motivo personalizado">×</button>
            </div>
            <div id="lc-rejection-new-wrap" class="lc-rejection-row" style="display:none">
              <input id="lc-rejection-new" maxlength="180" placeholder="Escribe un motivo nuevo" />
              <button type="button" id="lc-rejection-add" class="shy-btn">Guardar</button>
            </div>
          </div>
          <button type="button" class="lc-preview-toggle" id="lc-preview-toggle" aria-expanded="true" aria-controls="shy-obs">Texto de la plantilla</button>
          <textarea class="shy-obs" id="shy-obs" rows="4" maxlength="1024" placeholder="Plantilla…"></textarea>
          <div class="shy-tpl-actions">
            <button class="shy-btn shy-btn-send" id="shy-send-tpl" title="Envía la plantilla y después el aviso de 3 minutos">Enviar plantilla + 3 min</button>
            <button class="shy-btn shy-btn-copy" id="shy-copy-tpl" title="Copia la plantilla al portapapeles">Copiar</button>
          <button class="shy-btn shy-btn-ask" id="shy-ask" title="Envía: ¿Tiene alguna consulta adicional? De no responder en 3 min... y empieza el conteo">Consulta · 3 min</button>
          </div>
          <div class="shy-status" id="shy-status"></div>
          <div class="shy-actions" id="shy-actions">
            <button class="shy-btn shy-btn-close" id="shy-close">Cerrar ya</button>
            <button class="shy-btn shy-btn-cancel" id="shy-cancel">Cancelar auto</button>
          </div>
          <div class="shy-confirm" id="shy-confirm" style="display: none;">
            <span class="shy-confirm-text" id="shy-confirm-text">¿Cerrar ahora?</span>
            <button class="shy-btn shy-btn-yes" id="shy-confirm-yes">Sí</button>
            <button class="shy-btn shy-btn-no" id="shy-confirm-no">No</button>
          </div>
          <div class="shy-pending" id="shy-pending" hidden aria-live="off"></div>
        </div>
      </div>
    `;

    document.body.appendChild(container);

    shyInit();
    container.querySelector('#lc-toa-refresh')?.addEventListener('click',() => {
      const ticket=reduxSelectedTicketNum || getCurrentTicketNumber();
      const sot=ticket?tplSotFor(ticket):'';
      if(sot) lcToaLookup(sot,true);
    });

    const collapseBtn = container.querySelector('#lc-btn-collapse');
    const miniCube = container.querySelector('#lc-mini-cube');
    const disableTabBtn = container.querySelector('#lc-btn-disable-tab');
    const greetingPauseBtn = container.querySelector('#lc-btn-greeting-pause');
    greetingPauseBtn?.addEventListener('click', event => {
      event.stopPropagation();
      isGreetingPaused = !isGreetingPaused;
      chrome.storage.local.set({ lucario_greeting_paused: isGreetingPaused });
      updateGreetingPauseUI();
      showToast(isGreetingPaused ? 'Saludo automático pausado' : 'Saludo automático reanudado', isGreetingPaused ? 'warning' : 'info');
    });
    updateGreetingPauseUI();
    const dragHandle = container.querySelector('#lc-drag-handle');

    collapseBtn.addEventListener('click', () => {
      genieMinimize(container);
    });

    disableTabBtn.addEventListener('click', () => {
      setTabDisabledState(!isDisabledInThisTab);
    });
    updateDisableTabUI();

    makeWidgetDraggable(container, dragHandle);
    makeWidgetDraggable(container, miniCube, () => {
      genieRestore(container);
    });

    // Un formulario más alto nunca empuja la cabecera fuera de la pantalla.
    // ResizeObserver observa solo el contenedor: no usa mutaciones del contenido.
    const keepWidgetVisible = () => { if (!cubeTransitioning && !genieBusy) clampWidgetToViewport(container); };
    container.addEventListener('transitionend', e => {
      if (e.target !== container || e.propertyName !== 'width') return;
      cubeTransitioning = false;
      clampWidgetToViewport(container);
    });
    window.addEventListener('resize', keepWidgetVisible, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      const widgetSizeObserver = new ResizeObserver(keepWidgetVisible);
      widgetSizeObserver.observe(container);
    }
    requestAnimationFrame(keepWidgetVisible);


    // Sincronizar de inmediato con page-bridge.js para recibir tickets ASIGNADO capturados al cargar (con nonce)
    window.postMessage({ source: 'LUCARIO_CONTENT', action: 'BRIDGE_HELLO', _nonce: getBridgeNonce() }, '*');

    if (!isDisabledInThisTab) {
      startManualTicketMonitor();
      if (isScanningQueue) {
        startInstantInboxArrivalWatcher();
        runNextScannerStep();
      }
    }
  }


  function showToast(message, type = "info") {
    let toast = document.getElementById('lc-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'lc-toast';
      document.body.appendChild(toast);
    }
    toast.className = `lc-toast lc-toast-${type} lc-toast-show`;
    toast.innerText = message;

    clearTimeout(toast.dismissTimeout);
    toast.dismissTimeout = setTimeout(() => {
      toast.classList.remove('lc-toast-show');
    }, 3000);
  }

  // Plantillas: una sola resolución de gestión para ambos modos.
  const lcModes = { mode:'fields', rendered:'', entries:[] };
  let lcOcrJob = null;
  // Último resultado del OCR (texto reconocido, tecnología, serie y modelo). Solo uso interno: no se muestra.
  let lcOcrLast = null;
  const lcOcrTypes = ['Serie', 'MAC', 'UA', 'equipo'];
  const LC_OCR_MAX = 12 * 1024 * 1024;
  function lcCurrentTicket() { return String(reduxSelectedTicketNum || getCurrentTicketNumber() || ''); }
  function lcRefineTemplate(key, servicio, sub, context) {
    const unavailable=/^(?:fuera de toa|no disponible|sin datos|desconocido|n\/a|[-—]+)$/.test(servicio);
    if(key==='activacion'&&(!servicio||unavailable)) key=null;
    if(!key&&!unavailable){
      const kind=tplServiceKind(servicio);
      key=({entrega_mesh:'mesh',accesorio:'mesh',baja_accesorio:'desactivacion_mesh'})[kind]||kind||null;
      if(!key&&/\b(?:instalacion|activacion)\b/.test(servicio))key='activacion';
      if(!key&&/\breenvio\b/.test(servicio))key='reenvio';
    }
    if(key==='pext_ftth'||key==='pext_hfc'){
      const detail=String(context||'').match(/^\s*(?:Detalle|Tipo de derivaci[oó]n)[ \t]*:[ \t]*([^\r\n]+)/im);
      const choice=shyNorm(detail?.[1]||servicio);
      if(/sin servicio/.test(choice))return key+'_sin';
      if(key==='pext_ftth'&&/niveles fuera de rango/.test(choice))return 'pext_ftth_niveles';
      if(key==='pext_hfc'&&/intermitencia/.test(choice))return 'pext_hfc_inter';
      if(key==='pext_hfc'&&/catv|mala senal/.test(choice))return 'pext_hfc_catv';
    }
    return key;
  }
  function tplResolvedKey(f) {
    if(!f)return null;
    if(TPL_DEFS.some(x=>x.key===f.lcLocalTemplate))return f.lcLocalTemplate;
    const detected=tplDetect(f.ticketnum);
    if(Object.hasOwn(TPL_DEFAULTS,detected||''))return detected;
    if(detected==='pext_ftth'||detected==='pext_hfc'||detected==='pext_?'){
      const list=tplPextOptions(detected)||[...TPL_PEXT.ftth,...TPL_PEXT.hfc];
      return list.find(x=>x.key===f.pextType)?.key||null;
    }
    return TPL_DEFS.find(x=>x.key===f.lcLocalTemplate&&(!detected||detected!=='cintillo_?'||x.key.startsWith('cintillo_')))?.key||null;
  }
  function lcCanEditFields(f) {
    return Boolean(f && !isDisabledInThisTab && f.motivo !== 'irrelevante' && !['closed','closing'].includes(f.state));
  }
  function lcShowStatus(id,message){
    const el=document.getElementById(id);if(el)el.textContent=message;
  }
  function lcStopOcr(job = lcOcrJob) {
    if (!job || job !== lcOcrJob) return;
    lcOcrJob = null;
    job.watch.abort();
    document.documentElement.classList.remove('lc-ocr-picking');
    document.querySelectorAll('.lc-ocr-picker-highlight').forEach(el=>el.classList.remove('lc-ocr-picker-highlight'));
    job.highlight?.classList.remove('lc-ocr-photo-highlight');
    job.button?.setAttribute('aria-pressed', 'false');
    clearInterval(job.ticketWatch);
  }

  function lcOcrCurrent(job) {
    if (lcOcrJob !== job || job.ticket !== lcCurrentTicket() ||
        !job.input.isConnected || job.input.offsetParent === null || job.input.value !== job.startValue) return false;
    return lcCanEditFields(shyEnsureForm(job.ticket));
  }

  // Bytes originales de la foto (sin captura de pantalla). Devuelve null si no son accesibles.
  async function lcOcrOriginalBlob(img, signal) {
    const source = new URL(img.currentSrc || img.src, location.href);
    const allowed = /^(?:image\/(?:jpeg|png|webp|bmp|gif|avif)|application\/octet-stream)$/i;
    // Priorizar los bytes originales de la foto seleccionada cuando ya son accesibles desde el chat.
    if (source.protocol === 'blob:' || source.protocol === 'data:' || source.origin === location.origin) {
      try {
        const response = await fetch(source.href, { signal, credentials: 'same-origin' });
        const size = Number(response.headers.get('Content-Length'));
        if (response.ok && size <= LC_OCR_MAX) {
          const blob = await response.blob();
          if (blob.size && blob.size <= LC_OCR_MAX && allowed.test(blob.type)) return blob;
        }
      } catch { /* Si el origen deniega la lectura, probar el medio ya visible. */ }
    }
    if (signal.aborted) return null;
    try {
      if (img.complete && img.naturalWidth && img.naturalHeight) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.96));
        if (blob?.size && blob.size <= LC_OCR_MAX) return blob;
      }
    } catch { /* Las imágenes sin CORS requieren la ruta de lectura autorizada. */ }
    if (signal.aborted) return null;
    if (source.protocol === 'https:' && chrome.runtime.id !== 'lucario-sim-local') {
      try {
        const result = await chrome.runtime.sendMessage({ action: 'lcReadOcrPhoto', url: source.href });
        if (!signal.aborted && result?.ok && allowed.test(result.mime) && typeof result.base64 === 'string' &&
            result.base64.length <= Math.ceil(LC_OCR_MAX / 3) * 4) {
          const decoded = atob(result.base64);
          return new Blob([Uint8Array.from(decoded, c => c.charCodeAt(0))], { type: result.mime });
        }
      } catch { /* Si el host de Laraigo exige CORS/cookies especiales, usar el recorte visible. */ }
    }
    return null;
  }

  // Selector de imagen (como en plantillas-extension): al pulsar 🎯 el cursor permite hacer clic directamente en una
  // imagen del chat. Se resuelve la imagen bajo el cursor; no se elige ninguna automáticamente.
  function lcOcrImageFromEvent(event) {
    const usable = img => {
      if (!img || img.tagName !== 'IMG' || isElementInOurOverlay(img) || img.closest('.MuiAvatar-root, [class*="avatar" i]')) return false;
      const r = img.getBoundingClientRect(), src = img.currentSrc || img.src;
      if (r.width < 45 || r.height < 45 || !src || !img.complete || !img.naturalWidth) return false;
      try { return !/avatar|emoji|logo|profile|favicon|\.svg(?:[?#]|$)/i.test(new URL(src, location.href).pathname.slice(0, 250)); }
      catch { return false; }
    };
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) if (usable(el)) return el;
    const near = event.target?.closest?.('div,a,button,figure')?.querySelectorAll?.('img');
    for (const img of near || []) {
      const r = img.getBoundingClientRect();
      if (usable(img) && event.clientX >= r.left - 24 && event.clientX <= r.right + 24 && event.clientY >= r.top - 24 && event.clientY <= r.bottom + 24) return img;
    }
    return null;
  }

  async function lcOcrEncode(blob) {
    if (!blob?.size || blob.size > LC_OCR_MAX) return '';
    return await new Promise(resolve=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(typeof reader.result==='string'?reader.result.slice(reader.result.indexOf(',')+1):'');
      reader.onerror=()=>resolve('');
      reader.readAsDataURL(blob);
    });
  }

  // Cambio de plan: muestra qué dato se leyó, para detectar un error de un vistazo.
  function lcScanNote(job, chosen) {
    const row = job.input.closest('.lc-auth-equipment-row');
    if (!row?.lcSyncChips) return;
    row.querySelector('.lc-scan-note')?.remove();
    const note = document.createElement('div'); note.className = 'lc-scan-note';
    const isMac = (v) => /^[0-9A-F]{12}$/.test(String(v).replace(/[:.-]/g, ''));
    const label = document.createElement('span');
    label.textContent = `Leído: ${isMac(chosen) ? 'MAC' : 'SN'}${job.ua?.value && !job.ua.hidden ? ' y UA' : ''}`;
    note.append(label);
    job.input.addEventListener('input', (e) => { if (e.isTrusted) note.remove(); });
    row.append(note);
  }

  function lcApplySilentOcr(job, result) {
    if (!lcOcrCurrent(job) || !result?.ok) return false;
    const { kind, value } = result;
    if (!['Serie', 'MAC', 'UA'].includes(kind) || (job.kind !== 'equipo' && job.kind !== kind) ||
        (kind === 'UA' && job.kind !== 'UA') || typeof value !== 'string' || !/^[A-Z0-9:-]{7,24}$/.test(value)) return false;
    const id = authIdentifier(value);
    const chosen = kind === 'MAC' ? formattedCableMac(id) : id;
    if (job.ontOnly && (kind !== 'Serie' || !lcSacIsOntSerial(chosen))) return false;
    if (!chosen || (kind === 'UA' && !/^\d{7,18}$/.test(chosen))) return false;
    job.input.value = chosen;
    job.input.dispatchEvent(new Event('input', { bubbles: true }));
    const row = job.input.closest('.lc-auth-equipment-row');
    if (row) {
      const selects = row.querySelectorAll('select');
      if (result.equipmentType && selects[0]) {
        const typeOption = [...selects[0].options].find(option => option.value === result.equipmentType);
        if (typeOption && selects[0].value !== typeOption.value) {
          selects[0].value = typeOption.value;
          selects[0].dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (kind === 'MAC' && selects[0] && !selects[0].value) {
        const emta = [...selects[0].options].find(option => option.value === 'EMTA');
        if (emta) { selects[0].value = emta.value; selects[0].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if (result.model && selects[1]) {
        const target = String(result.model).toUpperCase().replace(/[^A-Z0-9]/g, '');
        const modelOption = [...selects[1].options].find(option => {
          const value = String(option.value).toUpperCase().replace(/[^A-Z0-9]/g, '');
          return value === target || (value && (value.includes(target) || target.includes(value)));
        });
        if (modelOption) { selects[1].value = modelOption.value; selects[1].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      job.detectedType = selects[0]?.value || '';
      job.detectedModel = selects[1]?.value && selects[1].value !== 'SIN IDENTIFICAR' ? selects[1].value : '';
    }
    if (kind === 'Serie' && job.ua?.isConnected && !job.ua.hidden && !job.ua.value && /^\d{7,18}$/.test(result.ua || '')) {
      job.ua.value = String(result.ua);
      job.ua.dispatchEvent(new Event('input', { bubbles: true }));
    }
    lcScanNote(job, chosen);
    return true;
  }

  function lcOpenOcr(input, kind, ua, button, ontOnly = false, onDone = null, plume = false) {
    const toggleOff = lcOcrJob?.button === button;
    lcStopOcr();
    const ticket = lcCurrentTicket();
    if (toggleOff || !ticket || !input?.isConnected || !lcOcrTypes.includes(kind)) return;
    if (chrome.runtime.id === 'lucario-sim-local' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) return;
    const root = findChatMessagesScrollContainer();
    const row = input.closest('.lc-auth-equipment-row');
    const equipmentType = row?.querySelector('select')?.value || '';
    const job = { ticket, input, kind, ua, button, root, equipmentType, ontOnly, onDone, plume, startValue: input.value,
      watch: new AbortController(), selecting: true };
    lcOcrJob = job;
    const { signal } = job.watch;
    button?.setAttribute('aria-pressed', 'true');
    if(chrome.runtime.id!=='lucario-sim-local')chrome.runtime.sendMessage({action:'lcWarmOcrEngine'}).catch(()=>{});
    job.ticketWatch = setInterval(() => { if (!lcOcrCurrent(job)) lcStopOcr(job); }, 350);
    document.documentElement.classList.add('lc-ocr-picking');
    job.picking=true;
    let hovered=null;
    const unhover=()=>{hovered?.classList.remove('lc-ocr-picker-highlight');hovered=null;};
    document.addEventListener('mouseover',event=>{
      if(!job.picking)return;
      const img=lcOcrImageFromEvent(event);
      if(img!==hovered){unhover();hovered=img;img?.classList.add('lc-ocr-picker-highlight');}
    },{capture:true,signal});
    document.addEventListener('click',async event=>{
      if(!job.picking||event.target===button||button?.contains(event.target))return;
      const img=lcOcrImageFromEvent(event);
      if(!img)return;
      event.preventDefault();event.stopPropagation();
      job.picking=false;unhover();document.documentElement.classList.remove('lc-ocr-picking');
      showToast('Analizando la imagen seleccionada…','info');
      const blob=await lcOcrOriginalBlob(img,signal);
      if(!blob){showToast('No pude abrir la foto original del chat.','warning');lcStopOcr(job);return;}
      await processPhoto(blob);
    },{capture:true,signal});
    window.addEventListener('keydown',event=>{if(event.key!=='Escape'||!job.picking)return;event.preventDefault();event.stopImmediatePropagation();lcStopOcr(job);},{capture:true,signal});
    showToast('Haz clic en la imagen del chat que quieres escanear (Esc cancela).','info');
    async function processPhoto(photo) {
      try {
        if (!photo || !lcOcrCurrent(job)) { if(!photo)showToast('No se pudo capturar el recorte. Inténtalo de nuevo.','warning');return; }
        showToast('Escaneando etiqueta del equipo en Lucario…', 'info');
        const base64 = await lcOcrEncode(photo);
        if (!base64 || !lcOcrCurrent(job)) return;
        const result = await chrome.runtime.sendMessage({
          action: 'lcScanChatPhoto', mime: photo.type, base64, kind: job.kind, equipmentType: job.equipmentType, plume: job.plume === true
        });
        lcOcrLast = { rawText: String(result?.rawText || ''), tech: String(result?.tech || ''), value: result?.value || '', model: result?.model || '', mac: String(result?.mac || '') };
        if (typeof job.onDone === 'function' && lcOcrCurrent(job)) job.onDone(lcOcrLast);
        if (lcApplySilentOcr(job,result)) {
          const equipment = job.detectedType ? ` · ${job.detectedType}${job.detectedModel ? `: ${job.detectedModel}` : ''}` : '';
          showToast(`${result.engine==='OCR.Space'?'OCR en nube aplicado':'Escaneo aplicado'}${equipment}. Revisa el resultado.`, 'info');
          if (job.ontOnly) job.input.form?.requestSubmit();
        }
        else showToast(job.ontOnly
          ? 'No encontré una serie ONT válida (normalmente 16 caracteres). Elige otra imagen donde la etiqueta se vea nítida.'
          : job.kind==='MAC'
            ? 'No pude leer la C MAC. Elige otra imagen donde la C MAC se vea nítida.'
            : 'No pude leer una serie clara. Elige otra imagen donde la etiqueta se vea nítida.', 'warning');
      } catch { showToast('No se pudo leer ese recorte. Intenta seleccionarlo otra vez.', 'warning'); }
      finally { lcStopOcr(job); }
    }
  }

  function lcPlanGroup(label) {
    const m = String(label || '').trim().toUpperCase().match(/^EQUIPOS\s+(?:A\s+)?(RETIRAR|INSTALAR)$/);
    return m ? m[1].toLowerCase() : '';
  }
  function lcPlanOmissions(f) {
    const selected = Array.isArray(f.lcPlanOmitted) ? f.lcPlanOmitted : [];
    return new Set(selected.filter(x=>x==='retirar'||x==='instalar'));
  }
  function lcPlanText(lines, entries, values, omit) {
    const out=lines.slice();
    const skip=new Set();
    entries.forEach((e,i)=>{
      if(e.optional && omit.has(e.optional)) {
        skip.add(e.index);
        if(e.index+1<lines.length && !lines[e.index+1].trim())skip.add(e.index+1);
      } else if(values[i]) out[e.index]=e.multiline?values[i]:e.label+':'+(e.equipment?'\n':' ')+values[i];
      else skip.add(e.index);
    });
    return out.filter((line,i)=>!skip.has(i)&&line.trim()).join('\n');
  }
  function lcSyncTemplateFromFields(f,key,lines,entries,omitted,signature) {
    if(!f||lcCurrentTicket()!==String(f.ticketnum)||lcModes.rendered!==signature||!lcCanEditFields(f)||tplResolvedKey(f)!==key)return;
    const values=entries.map(e=>e.optional&&omitted.has(e.optional)?'':e.get());
    const text=lcPlanText(lines,entries,values,omitted);
    const obs=document.getElementById('shy-obs');
    if(!obs||(obs.value===text&&f.obs===text))return;
    obs.value=text;f.obs=text;f.obsEdited=true;f.obsAuto=false;f.obsDirty=true;f.obsEditedAt=Date.now();shyApplyTemplateClosure(f,text);
    shySaveDraft(f);f.updated=Date.now();shySave();shyAutoSize(obs);
  }
  function lcValidateTemplateFields() {
    if(lcModes.mode!=='fields')return true;
    for(const e of lcModes.entries){
      const rows=e.state();
      if(e.equipment&&(rows.length>1||rows.some(r=>r.some(Boolean)))&&!e.validate())return false;
      if(e.multiple&&rows.length>1&&!e.validate())return false;
    }
    return true;
  }
  // Modo "Solo plantilla" · Cambio de equipo: desplegable de MOTIVO.
  // Escribe la línea directamente en el texto de la plantilla (área de observaciones).
  const LC_AUT_OPTIONS = ['CAMBIO A DOCSIS 3.0 A 3.1', 'SOT DE CAMBIO DE EQUIPO'];
  const LC_AUT_LINE_RE = /^(?:MOTIVO|CODIGO DE AUT\.?):.*$/im;
  function lcSimpleAutRender(f, key) {
    const root = document.getElementById('lc-template-assist');
    const host = document.getElementById('lc-template-fields');
    const obs = document.getElementById('shy-obs');
    let box = document.getElementById('lc-simple-aut');
    const show = key === 'equipo' && lcModes.mode === 'simple' && obs && root && host && /CAMBIO DE EQUIPO/i.test(obs.value) && LC_AUT_LINE_RE.test(obs.value) && lcCanEditFields(f);
    if (!show) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'lc-simple-aut'; box.className = 'lc-template-field';
      const label = document.createElement('label'); label.textContent = 'CODIGO DE AUT.'; label.htmlFor = 'lc-simple-aut-sel';
      const sel = document.createElement('select'); sel.className = 'tpl-select'; sel.id = 'lc-simple-aut-sel';
      sel.add(new Option('— Elige una opción —', '')); LC_AUT_OPTIONS.forEach(v => sel.add(new Option(v, v))); sel.add(new Option('Escribir manualmente', '__OTRO'));
      const manual = document.createElement('input'); manual.className = 'lc-auth-input'; manual.id = 'lc-simple-aut-manual'; manual.autocomplete = 'off'; manual.placeholder = 'Escribe el código'; manual.style.textTransform = 'uppercase'; manual.setAttribute('aria-label', 'Código de autorización manual');
      box.append(label, sel, manual);
      root.insertBefore(box, host);
      const apply = () => {
        const obsEl = document.getElementById('shy-obs');
        const form = closureFormsByTicket.get(box.dataset.ticket);
        if (!obsEl || !form || !LC_AUT_LINE_RE.test(obsEl.value)) return;
        const value = sel.value === '__OTRO' ? manual.value.trim().toUpperCase() : sel.value;
        const text = obsEl.value.replace(LC_AUT_LINE_RE, 'CODIGO DE AUT.: ' + value);
        obsEl.value = text; form.obs = text; form.obsEdited = true; form.obsAuto = false; form.obsDirty = true; form.obsEditedAt = Date.now();
        shyApplyTemplateClosure(form, text); shySaveDraft(form); form.updated = Date.now(); shySave(); shyAutoSize(obsEl);
      };
      sel.addEventListener('change', () => { manual.hidden = sel.value !== '__OTRO'; if (sel.value === '__OTRO') manual.focus(); apply(); });
      manual.addEventListener('input', apply);
      box._apply = apply;
    }
    box.hidden = false;
    box.dataset.ticket = String(f.ticketnum);
    // Sincroniza el desplegable con el texto actual, sin pisar lo que el usuario escribe a mano.
    const sel = box.querySelector('select'), manual = box.querySelector('input');
    if (!box.contains(document.activeElement)) {
      const current = (obs.value.match(LC_AUT_LINE_RE)?.[0] || '').replace(/^(?:MOTIVO|CODIGO DE AUT\.?):\s*/i, '').trim();
      const upper = current.toUpperCase();
      if (LC_AUT_OPTIONS.includes(upper)) { sel.value = upper; manual.value = ''; }
      else if (upper) { sel.value = '__OTRO'; manual.value = upper; }
      else { sel.value = ''; manual.value = ''; }
      manual.hidden = sel.value !== '__OTRO';
    }
  }
  function lcAssistModeRender(f) {
    const root=document.getElementById('lc-template-assist'); if(!root)return;
    const visible=lcCanEditFields(f);root.hidden=!visible;
    const host=document.getElementById('lc-template-fields');
    if(!visible){lcModes.rendered='';host.replaceChildren();return;}
    const auto=tplDetect(f.ticketnum);
    const wrap=document.getElementById('lc-template-fallback-wrap'), pick=document.getElementById('lc-template-fallback');
    const detectedLabel=TPL_DEFS.find(x=>x.key===auto)?.label || (String(auto||'').startsWith('pext_')?'Derivación PEXT (elige subtipo)':'Sin motivo detectado');
    const status=document.getElementById('lc-template-detected');
    if(status)status.textContent=`Detectado: ${detectedLabel}`;
    wrap.hidden=false;
    if(pick.dataset.ready!=='true'){
      pick.replaceChildren(new Option('Usar motivo detectado automáticamente',''));
      const groups=[['Operaciones',TPL_DEFS.filter(x=>!x.key.startsWith('pext_')&&x.key!=='mantto'&&x.key!=='registro')],['Derivaciones PEXT',TPL_DEFS.filter(x=>x.key.startsWith('pext_'))],['Mantenimiento',TPL_DEFS.filter(x=>x.key==='mantto')]];
      for(const [name,list] of groups){const optgroup=document.createElement('optgroup');optgroup.label=name;for(const item of list)optgroup.append(new Option(item.label,item.key));pick.append(optgroup);}
      pick.dataset.ready='true';
    }
    const defaultPick=Object.hasOwn(TPL_DEFAULTS,auto||'')?auto:(auto?.startsWith('pext_')&&f.pextType?f.pextType:'');
    if(document.activeElement!==pick)pick.value=f.lcLocalTemplate||defaultPick;
    const key=tplResolvedKey(f);
    const fieldsOn=Boolean(key&&lcModes.mode==='fields');host.hidden=!fieldsOn;
    lcSimpleAutRender(f,key);
    const signature=String(f.ticketnum)+'|'+key+'|'+lcModes.mode;
    if(lcModes.rendered===signature)return;
    lcModes.rendered=signature;host.replaceChildren();lcModes.entries=[];
    if(!fieldsOn)return;
    const optionalGroups=new Map(), omitted=key==='plan'?lcPlanOmissions(f):new Set();
    const restore=document.createElement('div');restore.className='lc-plan-restore';restore.hidden=true;
    const activeForm=()=>lcCurrentTicket()===String(f.ticketnum)&&lcModes.rendered===signature&&lcCanEditFields(f);
    function syncPlanGroups(){
      for(const [name,g] of optionalGroups){g.group.hidden=omitted.has(name);g.add.hidden=!g.group.hidden;}
      restore.hidden=![...optionalGroups.values()].some(g=>!g.add.hidden);
    }
    function togglePlanGroup(name,hide){
      if(!activeForm()||key!=='plan'||!optionalGroups.has(name)) return;
      if(hide)omitted.add(name);else omitted.delete(name);
      f.lcPlanOmitted=[...omitted];f.updated=Date.now();shySave();syncPlanGroups();
      lcSyncTemplateFromFields(f,key,lines,lcModes.entries,omitted,signature);
      lcRenderToaEquipment(lcToa.sot,lcToa.result,lcToa.busy);
      const g=optionalGroups.get(name);
      if(hide)g.add.focus();else g.group.querySelector('input')?.focus();
    }
    const base=tplBuild(key,f.ticketnum,tplGetName(),key.startsWith('pext_ftth_')||key==='mantto'?tplCollectText(f.ticketnum):'');
    const lines=base.split('\n'); const localDraft=f.lcFieldDrafts?.[key]||{};
    const catalog=lcModes.catalog;
    if(key==='cintillo_hfc'||key==='cintillo_ftth'){
      const isHfc=key==='cintillo_hfc', planoIndex=lines.findIndex(x=>/^PLANO:/i.test(x)), detailIndex=lines.findIndex(x=>/^DETALLE CINTILLOS:/i.test(x));
      const planoRow=document.createElement('div');planoRow.className='lc-template-field';
      const planoLabel=document.createElement('label');planoLabel.textContent='PLANO';
      const planoInput=document.createElement('input');planoInput.className='lc-auth-input';planoInput.autocomplete='off';planoInput.value=typeof localDraft[planoIndex]==='string'?localDraft[planoIndex]:lines[planoIndex]?.split(':').slice(1).join(':').trim()||'';
      planoRow.append(planoLabel,planoInput);host.append(planoRow);
      const title=document.createElement('div');title.className='lc-template-field';title.textContent=isHfc?'TAP Y BORNE':'FAT';host.append(title);
      const itemsHost=document.createElement('div');itemsHost.className='lc-cintillo-items';host.append(itemsHost);
      const oldItems=localDraft[detailIndex]?.items;
      const items=Array.isArray(oldItems)&&oldItems.length?oldItems.map(x=>({...x,numero:String(x.numero||''),borne:String(x.borne||''),status:x.status==='no_saturado'?'no_saturado':'saturado',cintillos:Array.isArray(x.cintillos)?x.cintillos.map(v=>String(v||'')):[]})):[{numero:'',borne:'',status:'saturado',cintillos:[]}];
      const updateCintDraft=()=>{
        if(!activeForm())return;
        f.lcFieldDrafts||={};f.lcFieldDrafts[key]||={};
        f.lcFieldDrafts[key][planoIndex]=planoInput.value;
        f.lcFieldDrafts[key][detailIndex]={items:items.map(x=>({...x,cintillos:x.cintillos.slice()}))};
        f.updated=Date.now();shySave();
        lcSyncTemplateFromFields(f,key,lines,lcModes.entries,new Set(),signature);
        lcRenderToaEquipment(lcToa.sot,lcToa.result,lcToa.busy);
      };
      planoInput.oninput=updateCintDraft;
      const renderCintItems=()=>{
        itemsHost.replaceChildren();
        items.forEach((item,i)=>{
          const card=document.createElement('fieldset');card.className='lc-cintillo-item';
          const legend=document.createElement('legend');legend.textContent=`${isHfc?'TAP':'FAT'} #${i+1}`;card.append(legend);
          const number=document.createElement('input');number.className='lc-auth-input';number.placeholder=isHfc?'Número de TAP':'Número de FAT';number.value=item.numero||'';
          const numberLabel=document.createElement('label');numberLabel.textContent=isHfc?'TAP':'FAT';card.append(numberLabel,number);
          let borne=null;
          if(isHfc){const borneLabel=document.createElement('label');borneLabel.textContent='Borne';borne=document.createElement('input');borne.className='lc-auth-input';borne.placeholder='Número de borne';borne.value=item.borne||'';card.append(borneLabel,borne);}
          const statusLabel=document.createElement('label');statusLabel.textContent='Estado';const status=document.createElement('select');status.className='tpl-select';
          status.add(new Option('Saturado','saturado'));status.add(new Option('No saturado','no_saturado'));status.value=item.status==='no_saturado'?'no_saturado':'saturado';card.append(statusLabel,status);
          const cintWrap=document.createElement('div');cintWrap.className='lc-cintillo-values';cintWrap.hidden=status.value==='saturado';
          const cintList=document.createElement('div');cintWrap.append(cintList);
          const renderCints=()=>{cintList.replaceChildren();item.cintillos.forEach((value,j)=>{
            const row=document.createElement('div');row.className='lc-cintillo-value-row';const input=document.createElement('input');input.className='lc-auth-input';input.placeholder='Número de cintillo';input.value=value;
            const remove=document.createElement('button');remove.type='button';remove.className='lc-cintillo-remove';remove.textContent='×';remove.title='Quitar cintillo';
            input.oninput=()=>{item.cintillos[j]=input.value;updateCintDraft();};remove.onclick=()=>{item.cintillos.splice(j,1);renderCints();updateCintDraft();};row.append(input,remove);cintList.append(row);
          });};renderCints();
          const addCint=document.createElement('button');addCint.type='button';addCint.className='lc-template-ocr';addCint.textContent='+ Agregar cintillo';addCint.onclick=()=>{item.cintillos.push('');renderCints();updateCintDraft();};cintWrap.append(addCint);card.append(cintWrap);
          const removeItem=document.createElement('button');removeItem.type='button';removeItem.className='lc-cintillo-remove-item';removeItem.textContent='Quitar '+(isHfc?'TAP':'FAT');removeItem.disabled=items.length===1;removeItem.onclick=()=>{items.splice(i,1);renderCintItems();updateCintDraft();};card.append(removeItem);
          number.oninput=()=>{item.numero=number.value;updateCintDraft();};if(borne)borne.oninput=()=>{item.borne=borne.value;updateCintDraft();};
          status.onchange=()=>{item.status=status.value;cintWrap.hidden=status.value==='saturado';updateCintDraft();};
          itemsHost.append(card);
        });
      };
      renderCintItems();
      const addItem=document.createElement('button');addItem.type='button';addItem.className='lc-template-ocr';addItem.textContent=`+ Agregar ${isHfc?'TAP':'FAT'}`;addItem.onclick=()=>{items.push({numero:'',borne:'',status:'saturado',cintillos:[]});renderCintItems();updateCintDraft();};host.append(addItem);
      lcModes.entries.push({index:planoIndex,label:'PLANO',state:()=>planoInput.value,get:()=>planoInput.value.trim()});
      lcModes.entries.push({index:detailIndex,label:'',multiline:true,state:()=>({items:items.map(x=>({...x,cintillos:x.cintillos.slice()}))}),get:()=>items.filter(x=>x.numero.trim()||x.borne.trim()||x.cintillos.some(c=>c.trim())).map(x=>{
        const number=x.numero.trim()||'?';const c=x.cintillos.map(v=>v.trim()).filter(Boolean).join(' / ')||'—';
        if(isHfc)return `TAP #${number}${x.borne.trim()?` X ${x.borne.trim()}`:''} ${x.status==='no_saturado'?`NO SATURADO / ${c}`:'SATURADO'}`;
        return `FAT #${number} ${x.status==='no_saturado'?`NO SATURADO / ${c}`:'SATURADO'}`;
      }).join('\n')});
      return;
    }
    const LC_CONF=['ATENDIDO','PENDIENTE','PENDIENTE - DERIVADO A SISTEMAS','PENDIENTE - DERIVADO A SISTEMAS CATV','PENDIENTE - DERIVADO A CONMUTACION','PENDIENTE - INCIDENCIA PARCIAL EN APLICATIVO SGA','PENDIENTE - AVERIA MASIVA'];
    if(key==='reenvio'){
      const ci=lines.findIndex(x=>/^CONFORMIDAD:/i.test(x));
      if(ci>=0&&!lines.some(x=>/^OBS:/i.test(x)))lines.splice(ci+1,0,'OBS: ');
    }
    const isPlume=/^plume_/.test(key);
    lines.forEach((line,index)=>{
      const parts=line.match(/^([^:]{2,45}):\s*(.*)$/);
      if(key==='reenvio'&&parts&&/^CONFORMIDAD$/i.test(parts[1])){
        const row=document.createElement('div');row.className='lc-template-field';
        const title=document.createElement('label');title.textContent='CONFORMIDAD';
        const sel=document.createElement('select');sel.className='tpl-select';sel.id='lc-fill-'+index;title.htmlFor=sel.id;
        LC_CONF.forEach(v=>sel.add(new Option(v,v)));sel.add(new Option('OTRO (ESCRIBIR MANUAL)','__OTRO'));
        const manual=document.createElement('input');manual.className='lc-auth-input';manual.autocomplete='off';manual.placeholder='Escribe la conformidad';manual.style.textTransform='uppercase';manual.setAttribute('aria-label','Conformidad manual');
        const saved=String(typeof localDraft[index]==='string'?localDraft[index]:parts[2]).trim();
        if(saved.startsWith('@@')){sel.value='__OTRO';manual.value=saved.slice(2);}
        else{const cur=saved.toUpperCase();sel.value=LC_CONF.includes(cur)?cur:'ATENDIDO';}
        const syncManual=()=>{manual.hidden=sel.value!=='__OTRO';};syncManual();
        sel.addEventListener('change',()=>{syncManual();if(sel.value==='__OTRO')manual.focus();});
        row.append(title,sel,manual);host.append(row);
        const confText=()=>sel.value==='__OTRO'?manual.value.trim().toUpperCase():sel.value;
        lcModes.entries.push({index,label:'CONFORMIDAD',multiline:true,state:()=>sel.value==='__OTRO'?'@@'+manual.value:sel.value,get:()=>'CONFORMIDAD:  '+confText()});
        lcModes.confSelect=sel;lcModes.confText=confText;lcModes.confManual=manual;
        return;
      }
      if(key==='reenvio'&&parts&&/^OBS$/i.test(parts[1])){
        const row=document.createElement('div');row.className='lc-template-field';
        const title=document.createElement('label');title.textContent='OBS';
        const inp=document.createElement('input');inp.className='lc-auth-input';inp.autocomplete='off';inp.id='lc-fill-'+index;title.htmlFor=inp.id;
        inp.style.textTransform='uppercase';inp.value=typeof localDraft[index]==='string'?localDraft[index]:'';
        title.htmlFor=inp.id;row.append(title,inp);host.append(row);
        const sel=lcModes.confSelect,confText=lcModes.confText||(()=>sel?.value||'');
        const pending=()=>/^PENDIENTE/.test(confText());
        const sync=()=>{row.hidden=!pending();};
        sync();sel?.addEventListener('change',sync);lcModes.confManual?.addEventListener('input',sync);
        lcModes.entries.push({index,label:'OBS',state:()=>inp.value,get:()=>pending()?inp.value.trim().toUpperCase():''});
        return;
      }
      if(key==='equipo'&&parts&&/^(?:MOTIVO|CODIGO DE AUT\.?)$/i.test(parts[1])){
        const AUT_OPTIONS=['CAMBIO A DOCSIS 3.0 A 3.1','SOT DE CAMBIO DE EQUIPO'];
        const row=document.createElement('div');row.className='lc-template-field';
        const title=document.createElement('label');title.textContent='CODIGO DE AUT.';
        const sel=document.createElement('select');sel.className='tpl-select';sel.id='lc-fill-'+index;title.htmlFor=sel.id;
        sel.add(new Option('— Elige una opción —',''));AUT_OPTIONS.forEach(v=>sel.add(new Option(v,v)));sel.add(new Option('Escribir manualmente','__OTRO'));
        const manual=document.createElement('input');manual.className='lc-auth-input';manual.autocomplete='off';manual.placeholder='Escribe el código';manual.style.textTransform='uppercase';manual.setAttribute('aria-label','Código de autorización manual');
        const saved=String(typeof localDraft[index]==='string'?localDraft[index]:parts[2]).trim();
        if(saved.startsWith('@@')){sel.value='__OTRO';manual.value=saved.slice(2);}
        else sel.value=AUT_OPTIONS.includes(saved.toUpperCase())?saved.toUpperCase():'';
        const syncManual=()=>{manual.hidden=sel.value!=='__OTRO';};syncManual();
        sel.addEventListener('change',()=>{syncManual();if(sel.value==='__OTRO')manual.focus();});
        row.append(title,sel,manual);host.append(row);
        const autText=()=>sel.value==='__OTRO'?manual.value.trim().toUpperCase():sel.value;
        lcModes.entries.push({index,label:parts[1],state:()=>sel.value==='__OTRO'?'@@'+manual.value:sel.value,get:()=>autText()});
        return;
      }
      if(!parts||/^(?:N\. TICKET|TICKET|REALIZADO POR|ESTADO|CONFORMIDAD)$/i.test(parts[1]))return;
      const label=parts[1], equipment=/^EQUIPOS?\b/i.test(label);
      if(isPlume&&/^MAC\s+REPETIDOR$/i.test(label)){
        // La MAC se captura junto con la SERIE (bloque lc-plume-group); esta línea no se pinta sola.
        lcModes.entries.push({index,label,multiline:true,state:()=>'',get:()=>''});
        return;
      }
      if(isPlume&&/^SERIE\s+REPETIDOR$/i.test(label)){
        const group=document.createElement('div');group.className='lc-plume-group';
        const listHost=document.createElement('div');listHost.className='lc-plume-list';group.append(listHost);host.append(group);
        const saved=Array.isArray(localDraft[index])?localDraft[index]:[];
        const pairs=saved.length?saved.map(p=>({serie:String(p?.serie||''),mac:String(p?.mac||'')})):[{serie:'',mac:''}];
        const renderItems=()=>{
          listHost.replaceChildren();
          pairs.forEach((pair,i)=>{
            const item=document.createElement('div');item.className='lc-plume-item';
            const top=document.createElement('div');top.className='lc-plume-top';
            const scan=document.createElement('button');scan.type='button';scan.className='lc-template-ocr';scan.textContent='🎯';scan.setAttribute('aria-label',`Escanear repetidor ${i+1}`);scan.setAttribute('aria-pressed','false');scan.title='Arrastra un recuadro sobre la etiqueta; Esc para cancelar';
            if(i){const remove=document.createElement('button');remove.type='button';remove.className='lc-repeater-series-remove';remove.textContent='Quitar';remove.setAttribute('aria-label',`Quitar repetidor ${i+1}`);remove.onclick=()=>{pairs.splice(i,1);renderItems();persistAndUpdate();};top.append(remove);}
            const serie=document.createElement('input');serie.className='lc-auth-input';serie.autocomplete='off';serie.spellcheck=false;serie.placeholder='Serie del repetidor';serie.setAttribute('aria-label',`Serie del repetidor ${i+1}`);serie.value=pair.serie;
            const mac=document.createElement('input');mac.className='lc-auth-input';mac.autocomplete='off';mac.spellcheck=false;mac.placeholder='MAC del repetidor';mac.setAttribute('aria-label',`MAC del repetidor ${i+1}`);mac.value=pair.mac;mac.style.textTransform='uppercase';
            serie.oninput=()=>{pair.serie=serie.value;};
            mac.oninput=()=>{pair.mac=mac.value;};
            scan.onclick=()=>lcOpenOcr(serie,'Serie',null,scan,false,(res)=>{
              // Del mismo recorte se toma la MAC si aparece como "MAC: …" en el texto leído.
              const m=/^[0-9A-F]{12}$/.test(res?.mac||'')?res.mac:lcMacFromRawText(res?.rawText);
              if(m&&!mac.value.trim()){mac.value=m;mac.dispatchEvent(new Event('input',{bubbles:true}));}
            }, true);
            const serieRow=document.createElement('div');serieRow.className='lc-plume-serie';serieRow.append(serie,scan);
            if(i)item.append(top);
            item.append(serieRow,mac);listHost.append(item);
          });
        };
        renderItems();
        const add=document.createElement('button');add.type='button';add.className='lc-repeater-series-add';add.textContent='+ Agregar repetidor';add.onclick=()=>{pairs.push({serie:'',mac:''});renderItems();persistAndUpdate();listHost.lastElementChild?.querySelector('input')?.focus();};group.append(add);
        lcModes.entries.push({index,label,multiline:true,state:()=>pairs.map(p=>({...p})),get:()=>pairs.filter(p=>p.serie.trim()||p.mac.trim()).map(p=>['SERIE REPETIDOR: '+lcRepeaterFieldText(p.serie),'MAC REPETIDOR: '+p.mac.trim().toUpperCase()].join('\n')).join('\n')});
        return;
      }
      if((key==='mesh'||key==='desactivacion_mesh')&&/^SERIE\s+REPETIDOR$/i.test(label)){
        const group=document.createElement('div');group.className='lc-repeater-series';
        const rowHost=document.createElement('div');rowHost.className='lc-repeater-series-list';group.append(rowHost);host.append(group);
        const saved=Array.isArray(localDraft[index])?localDraft[index].map(v=>String(v||'')):[String(localDraft[index]||parts[2]||'')];
        const values=saved.length?saved:[''];
        const renderRows=()=>{
          rowHost.replaceChildren();
          values.forEach((value,i)=>{
            const row=document.createElement('div');row.className='lc-repeater-series-row'+(i?' has-remove':'');
            const field=document.createElement('input');field.className='lc-auth-input';field.autocomplete='off';field.spellcheck=false;field.placeholder='Serie del repetidor';field.setAttribute('aria-label',`Serie del repetidor ${i+1}`);field.value=value;
            const scan=document.createElement('button');scan.type='button';scan.className='lc-template-ocr';scan.textContent='🎯';scan.setAttribute('aria-label',`Escanear repetidor ${i+1}`);scan.setAttribute('aria-pressed','false');scan.title='Arrastra un recuadro sobre la etiqueta del repetidor';scan.onclick=()=>lcOpenOcr(field,'Serie',null,scan);
            row.append(field,scan);
            if(i){const remove=document.createElement('button');remove.type='button';remove.className='lc-repeater-series-remove';remove.textContent='Quitar';remove.setAttribute('aria-label',`Quitar repetidor ${i+1}`);remove.onclick=()=>{values.splice(i,1);renderRows();persistAndUpdate();};row.append(remove);}
            field.oninput=()=>{values[i]=field.value;};
            rowHost.append(row);
          });
        };
        renderRows();
        const add=document.createElement('button');add.type='button';add.className='lc-repeater-series-add';add.textContent='+ Agregar repetidor';add.onclick=()=>{values.push('');renderRows();persistAndUpdate();rowHost.lastElementChild?.querySelector('input')?.focus();};group.append(add);
        // multiline: cada repetidor lleva su propia línea "SERIE REPETIDOR: ..."; sin esto solo la primera tenía la etiqueta.
        lcModes.entries.push({index,label,multiline:true,multiple:true,state:()=>values.slice(),get:()=>values.map(lcRepeaterFieldText).filter(Boolean).map(v=>label+': '+v).join('\n'),validate:()=>{
          const missing=values.findIndex(v=>!String(v||'').trim());
          if(missing>=0){rowHost.children[missing]?.querySelector('input')?.focus();return false;}
          return true;
        }});
        return;
      }
      if(equipment&&catalog){
        const group=document.createElement('fieldset');group.className='lc-tpl-equipment-group';
        const legend=document.createElement('legend');legend.textContent=label;group.append(legend);
        const optional=key==='plan'?lcPlanGroup(label):'';
        if(optional){
          group.id='lc-plan-group-'+optional;
          const hide=document.createElement('button');hide.type='button';hide.className='lc-plan-hide';hide.textContent='Quitar sección';
          hide.setAttribute('aria-label','Quitar equipos a '+optional);
          hide.onclick=()=>togglePlanGroup(optional,true);group.append(hide);
          const add=document.createElement('button');add.type='button';add.className='lc-plan-add';add.textContent='+ Equipos a '+optional;
          add.setAttribute('aria-controls',group.id);add.onclick=()=>togglePlanGroup(optional,false);
          restore.append(add);optionalGroups.set(optional,{group,add});
        }
        const box=document.createElement('div');box.id='lc-tpl-gear-'+index+(/retirar/i.test(label)?'-remove':'');
        // Cambio de plan usa la distribución simple (serie + 🎯, Quitar a todo el ancho), sin EMTA/ONT ni Deco/Repetidor.
        if(['activacion','reenvio','traslado','traslado_interno'].includes(key)&&!/retirar/i.test(label))box.dataset.layout='plantillas';
        if(key==='plan')box.dataset.chips='1';
        box.dataset.addLabel=/retirar/i.test(label)?'+ Agregar retiro':/instalar/i.test(label)?'+ Agregar instalación':'+ Agregar equipo';group.append(box);host.append(group);
        const list=authEquipmentList(box,catalog,true,true);list.reset();
        const rows=()=>[...box.querySelectorAll('.lc-auth-equipment-row')];
        const history=Array.isArray(localDraft[index])?localDraft[index]:[];
        for(let j=1;j<history.length;j++)box.querySelector('.lc-auth-equipment-add').click();
        history.forEach((v,i)=>{
          const row=rows()[i];if(!row)return;
          const [sn,ua,type,model]=row.children;
          sn.value=v[0];type.value=v[2];type.dispatchEvent(new Event('change'));ua.value=v[1];
          const repeat=type.value==='REPETIDOR';
          if(!repeat||!authRepeaterModel(sn.value,type.value)){
            const saved=repeat?authShortRepeaterName(v[3]):v[3];
            if(saved&&[...model.options].some(o=>o.value===saved))model.value=saved;
          }
        });
        const state=()=>rows().map(row=>[...row.children].slice(0,4).map(el=>el.value));
        const prepare=(types)=>{
          if(!activeForm()||group.hidden||lcToaRowsOccupied({state}))return;
          for(let j=1;j<types.length;j++)box.querySelector('.lc-auth-equipment-add').click();
          const r=rows();
          types.forEach((type,i)=>{
            const sel=r[i]?.children[2];
            if(sel&&type&&[...sel.options].some(o=>o.value===type)){sel.value=type;sel.dispatchEvent(new Event('change',{bubbles:true}));}
          });
          persist();
        };
        lcModes.entries.push({index,label,equipment:true,optional,state,group,prepare,get:()=>list.readPreview(),validate:()=>list.read()});
        return;
      }
      const row=document.createElement('div');row.className='lc-template-field';
      const title=document.createElement('label');const field=document.createElement('input');field.className='lc-auth-input';field.id='lc-fill-'+index;field.autocomplete='off';field.value=typeof localDraft[index]==='string'?localDraft[index]:parts[2];
      title.htmlFor=field.id;title.textContent=label;row.append(title,field);
      host.append(row);
      if(/SERIE|MAC|\bONT\b|\bUA\b/i.test(label)){
        const scan=document.createElement('button');scan.type='button';scan.className='lc-template-ocr';scan.textContent='🎯';scan.setAttribute('aria-label','Escanear equipo');scan.setAttribute('aria-pressed','false');scan.title='Arrastra un recuadro sobre la etiqueta; Esc para cancelar';
        scan.onclick=()=>lcOpenOcr(field,/mac/i.test(label)?'MAC':/\bua\b/i.test(label)?'UA':'Serie',null,scan);
        row.append(scan);
      }
      lcModes.entries.push({index,label,state:()=>field.value,get:()=>/\b(?:REPETIDOR|MESH)\b/i.test(label) ? lcRepeaterFieldText(field.value) : field.value.trim()});
    });
    const persist=()=>{
      if(lcCurrentTicket()!==String(f.ticketnum)||lcModes.rendered!==signature)return;
      f.lcFieldDrafts||={}; f.lcFieldDrafts[key]=Object.fromEntries(lcModes.entries.map(e=>[e.index,e.state()]));
      f.updated=Date.now();shySave();
    };
    const persistAndUpdate=()=>{
      persist();
      lcSyncTemplateFromFields(f,key,lines,lcModes.entries,omitted,signature);
      lcRenderToaEquipment(lcToa.sot,lcToa.result,lcToa.busy);
    };
    host.oninput=persistAndUpdate;host.onchange=persistAndUpdate;host.onclick=e=>{if(e.target.closest('.lc-auth-equipment-add,.lc-auth-equipment-row button'))queueMicrotask(persistAndUpdate);};
    for(const ev of ['keydown','keyup','keypress'])host['on'+ev]=e=>e.stopPropagation();
    if(optionalGroups.size){host.append(restore);syncPlanGroups();}
  }
  function lcInitTools() {
    const id=(x)=>document.getElementById(x);
    const locate=()=>{const key=lcCurrentTicket();return key?shyEnsureForm(key):null;};
    id('lc-toa-equipment-prepare').onclick=lcPrepareFromToa;
    id('lc-template-fallback').onchange=e=>{
      const f=locate();if(!lcCanEditFields(f))return;
      const old=f.lcLocalTemplate||'';
      if(f.obsEdited&&String(f.obs||'').trim()&&!window.confirm('¿Cambiar la gestión y reemplazar el texto editado?')){e.target.value=old;return;}
      f.obsEdited=false;f.obsAuto=true;
      f.lcLocalTemplate=e.target.value||null;f.updated=Date.now();
      tplAutoFill(f);shySave();shyRender();
    };
    const panel=id('lc-sac-panel'), toggle=id('lc-sac-toggle'), serial=id('lc-sac-serial'), submit=id('lc-sac-search'), clearButton=id('lc-sac-clear'), scanButton=id('lc-sac-scan');
    let rows=[], tableHtml='', cssText='', sequence=0;
    const sacStatus=(message,state='idle')=>{panel.dataset.status=state;lcShowStatus('lc-sac-status',message);};
    // Abajo a la izquierda; si el widget de Lucario está a la izquierda, SAC va a la derecha.
    const pinBottomLeft=()=>{
      const widget=document.getElementById('lucario-container');
      const r=widget?.getBoundingClientRect();
      const widgetOnLeft=Boolean(r&&r.width&&r.left+r.width/2<=window.innerWidth/2);
      panel.style.top='auto';
      panel.style.bottom='8px';
      panel.style.left=widgetOnLeft?'auto':'8px';
      panel.style.right=widgetOnLeft?'8px':'auto';
    };
    const normalizeSacSerial=lcSacNormalizeSerial;
    serial.oninput=()=>{const value=normalizeSacSerial(serial.value);if(serial.value!==value)serial.value=value;};
    scanButton.onclick=()=>lcOpenOcr(serial,'Serie',null,scanButton,true);
    const close=()=>{++sequence;panel.hidePopover();toggle.setAttribute('aria-expanded','false');serial.value='';rows=[];paint();submit.disabled=false;sacStatus('Introduce una serie ONT.');toggle.focus();};
    const paint=()=>{
      const wrap=id('lc-sac-table-wrap'), view=id('lc-sac-view'), q='';
      const shadow=view.shadowRoot||view.attachShadow({mode:'open'});
      shadow.replaceChildren();
      if(!rows.length||!tableHtml){wrap.hidden=true;return 0;}
      const style=document.createElement('style');style.textContent=cssText;
      const tpl=document.createElement('template');tpl.innerHTML=tableHtml;
      shadow.append(style,tpl.content);
      for(const tr of shadow.querySelectorAll('tbody tr')){
        const failed=/FAILED|FALLIDO|ERROR/i.test(tr.textContent);
        for(const img of tr.querySelectorAll('img')){
          const hint=(img.alt+' '+img.title+' '+img.src);
          const red=/fail|fall|error|rojo/i.test(hint)||(!/succ|exit|green|verde/i.test(hint)&&failed);
          const path=red?'assets/status-light-red16.png':'assets/status-light-green16.png';
          img.src=getAssetUrl(path)||path;img.alt=red?'Fallido':'Exitoso';img.width=12;img.height=12;
          img.style.cssText='display:inline-block;vertical-align:middle;margin:0 2px 0 0;width:12px;height:12px';
        }
      }
      let n=0;
      for(const tr of shadow.querySelectorAll('tbody tr')){const show=!q||shyNorm(tr.textContent).includes(q);tr.style.display=show?'':'none';if(show)n++;}
      wrap.hidden=false;
      return n;
    };
    clearButton.onclick=()=>{++sequence;serial.value='';rows=[];paint();submit.disabled=false;sacStatus('Introduce una serie ONT.');serial.focus();};
    toggle.onclick=()=>{
      if(panel.matches(':popover-open')){close();return;}
      if(isDisabledInThisTab)return;
      panel.showPopover();
      pinBottomLeft();
      toggle.setAttribute('aria-expanded','true');serial.focus();
    };
    id('lc-sac-close').onclick=close;panel.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();}};
    panel.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled||isDisabledInThisTab)return;
      const value=normalizeSacSerial(serial.value);
      rows=[];paint();
      if(!lcSacIsOntSerial(value)){sacStatus(value.length<15?'La serie ONT está incompleta.':'La serie debe tener 16 caracteres (algunas ZTE usan 15) e iniciar con 4 o 5.','error');return;}
      serial.value=value;submit.disabled=true;const q=++sequence;sacStatus('Consultando historial…','loading');
      let timer;
      const response=await Promise.race([
        chrome.runtime.sendMessage({action:'lcSacLookup',serial:value}).catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,status:'timeout'}),15000);})
      ]);
      clearTimeout(timer);
      if(q!==sequence)return;submit.disabled=false;
      if(!response?.ok){sacStatus(({no_tab:'Abre SAC e inicia sesión en otra pestaña de Edge.',auth:'La sesión de SAC no está activa.',unexpected:'No encontré una tabla de historial reconocible en SAC.',timeout:'SAC tardó demasiado. Revisa que la pestaña siga abierta e intenta otra vez.'})[response?.status]||'No se pudo consultar SAC en esta sesión.','error');return;}
      tableHtml=typeof response.html==='string'?response.html:'';cssText=typeof response.css==='string'?response.css:'';rows=Array.isArray(response.rows)?response.rows:[];paint();sacStatus(rows.length?rows.length+' registros · hasta 25 resultados':'Sin registros para esa serie.',rows.length?'ready':'empty');
    };
  }

  initUI();

})();
