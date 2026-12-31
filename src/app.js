const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const state = {
  tab: 'home',
  file: null,
  pendingCategory: null,
  pendingUploadAfterLogin: false,
  adminUnlocked: false,
  busy: false,
  uploads: loadUploads(),
  latestUrl: ''
};

function loadUploads() {
  try { return JSON.parse(localStorage.getItem('klyro_uploads') || '[]').slice(0, 30); }
  catch { return []; }
}
function saveUploads() {
  try { localStorage.setItem('klyro_uploads', JSON.stringify(state.uploads.slice(0, 30))); } catch {}
}
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function bytesLabel(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function toast(message, type = '') {
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  $('#toastRegion').appendChild(node);
  setTimeout(() => node.remove(), 3200);
}
function addMessage(role, html) {
  const row = document.createElement('div');
  row.className = `message ${role}`;
  if (role === 'assistant') {
    row.innerHTML = `<div class="message-avatar">K</div><div class="message-body">${html}</div>`;
  } else {
    row.innerHTML = `<div class="message-body">${html}</div>`;
  }
  $('#conversationInner').appendChild(row);
  $('#conversationInner').scrollTop = $('#conversationInner').scrollHeight;
  return row;
}
function showConversation() {
  switchTab('conversation');
}
function switchTab(tab) {
  state.tab = tab;
  $('#homeView').classList.toggle('hidden', tab !== 'home');
  $('#conversationView').classList.toggle('hidden', tab !== 'conversation');
  $('#libraryView').classList.toggle('hidden', tab !== 'library');
  $('#toolsView').classList.toggle('hidden', tab !== 'tools');
  $$('.side-link[data-tab],.bottom-link[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab || (tab === 'conversation' && button.dataset.tab === 'home')));
  if (tab === 'library') renderHistory();
  closeSidebar();
}
function openSidebar() {
  $('#sidebar').classList.add('open');
  $('#sidebarScrim').classList.add('show');
}
function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebarScrim').classList.remove('show');
}
function setGreeting() {
  const hour = new Date().getHours();
  $('#greeting').textContent = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
function formatDate(value) {
  try { return new Date(value).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'}); }
  catch { return ''; }
}

async function checkAdmin() {
  try {
    const response = await fetch('/api/admin', { credentials: 'same-origin' });
    const data = await response.json();
    state.adminUnlocked = Boolean(data.authenticated);
  } catch { state.adminUnlocked = false; }
  updateAdminState();
}
function updateAdminState() {
  $('#adminState').textContent = state.adminUnlocked ? 'Unlocked' : 'Locked';
  $('#adminOpen').classList.toggle('active', state.adminUnlocked);
}
function openAdminModal() {
  $('#adminError').classList.add('hidden');
  $('#adminPassword').value = '';
  $('#adminModal').classList.remove('hidden');
  setTimeout(() => $('#adminPassword').focus(), 50);
}
function closeAdminModal() { $('#adminModal').classList.add('hidden'); }
async function logoutAdmin() {
  try {
    await fetch('/api/admin', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      credentials:'same-origin',
      body:JSON.stringify({action:'logout'})
    });
  } catch {}
  state.adminUnlocked = false;
  updateAdminState();
  toast('Admin access locked.');
}

function openPicker(category = null, autoUpload = false) {
  state.pendingCategory = category;
  state.pendingUploadAfterLogin = autoUpload;
  const picker = $('#filePicker');
  picker.value = '';
  picker.accept = category === 'image' ? 'image/*' : category === 'video' ? 'video/*' : '*/*';
  picker.click();
}
function setAttachment(file) {
  state.file = file;
  $('#attachmentPreview').classList.remove('hidden');
  $('#attachmentName').textContent = `${file.name} · ${bytesLabel(file.size)}`;
  $('#attachmentType').textContent = file.type.startsWith('image/') ? 'IMAGE' : file.type.startsWith('video/') ? 'VIDEO' : 'FILE';
  if (state.tab === 'home') $('#commandInput').focus();
}
function clearAttachment() {
  state.file = null;
  $('#attachmentPreview').classList.add('hidden');
  $('#attachmentName').textContent = '';
  $('#filePicker').value = '';
}

function detectCategory(text) {
  const value = text.toLowerCase().trim().replace(/^\//, '');
  const patterns = [
    [/^(host|upload)\s+(file|files)$/, 'file'],
    [/^(host|upload)\s+(image|images|photo|photos)$/, 'image'],
    [/^(host|upload)\s+(video|videos)$/, 'video'],
    [/^(file|files)\s+host(ing)?$/, 'file'],
    [/^(image|images|photo|photos)\s+host(ing)?$/, 'image'],
    [/^(video|videos)\s+host(ing)?$/, 'video']
  ];
  for (const [pattern, category] of patterns) {
    if (pattern.test(value)) return category;
  }
  return null;
}
function isHostCommand(text) {
  return Boolean(detectCategory(text));
}

function parseCurlUrl(text) {
  const match = text.trim().match(/^\/?curl\s+(.+)$/i);
  if (!match) return null;

  let value = match[1].trim();

  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }

  return value;
}

async function runHttpRequest(url) {
  const row = addMessage(
    'assistant',
    '<p>Sending HTTPS GET request…</p><div class="progress-line"><span></span></div>'
  );

  try {
    const response = await fetch('/api/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'same-origin',
      body: JSON.stringify({ url })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}).`);
    }

    let body = data.body ?? '';

    try {
      body = JSON.stringify(JSON.parse(body), null, 2);
    } catch {}

    const headers = Object.entries(data.headers || {})
      .map(([key, value]) => `${key}: ${value}`)
      .join('\n');

    const output = [
      `HTTP ${data.status} ${data.statusText || ''}`.trim(),
      `URL: ${data.url}`,
      `Content-Type: ${data.contentType || 'unknown'}`,
      `Downloaded: ${bytesLabel(data.bytes || 0)}`,
      headers ? `\nHeaders:\n${headers}` : '',
      `\nResponse body:\n${body}`
    ].filter(Boolean).join('\n');

    row.querySelector('.message-body').innerHTML =
      `<p><strong>HTTP request completed</strong></p><pre>${escapeHTML(output)}</pre>`;

  } catch (error) {
    row.querySelector('.message-body').innerHTML =
      `<p><strong>Request failed.</strong></p>
       <p>${escapeHTML(error.message)}</p>
       <p>Use: <code>curl https://api.github.com</code></p>`;
  }
}

async function handleSend() {
  if (state.busy) return;

  const input = $('#commandInput');
  const text = input.value.trim();

  if (!text && !state.file) return;

  input.value = '';
  showConversation();

  if (text) addMessage('user', escapeHTML(text));

  const category = detectCategory(text);

  if (category) {
    if (!state.file) {
      state.pendingCategory = category;
      addMessage('assistant', `Select a ${category} to upload. Use the <strong>+</strong> button or choose a file now.`);
      openPicker(category, false);
      return;
    }

    await uploadCurrentFile(category);
    return;
  }

  if (state.file) {
    addMessage(
      'assistant',
      'Your file is attached. Run <code>/host file</code>, <code>/host image</code>, or <code>/host video</code> to send it to DropLink.'
    );
    return;
  }

  await runLocalCommand(text);
}

async function runLocalCommand(text) {
  const command = text.toLowerCase().trim();
  const curlUrl = parseCurlUrl(text);

  if (curlUrl) {
    await runHttpRequest(curlUrl);
    return;
  }

  if (command === 'curl' || command === '/curl') {
    addMessage(
      'assistant',
      'Usage: <code>curl https://api.github.com</code>. Only public HTTPS GET requests are supported; this is not a general-purpose shell.'
    );
    return;
  }

  if (command === '/help' || command === 'help' || command === '/docs' || command === 'docs') {
    addMessage(
      'assistant',
      `<p><strong>Klyro command guide</strong></p>
       <p>
       <code>/host file</code> — upload a file<br>
       <code>/host image</code> — upload an image<br>
       <code>/host video</code> — upload a video<br>
       <code>curl https://api.github.com</code> — send a public HTTPS GET request<br>
       <code>/status</code> — check DropLink service<br>
       <code>/history</code> — view recent upload links<br>
       <code>/theme</code> — switch light/dark mode<br>
       <code>/clear</code> — clear this session<br>
       <code>/help</code> or <code>/docs</code> — show this guide
       </p>
       <p>Tip: You can also select a file with <strong>+</strong>, then type the hosting command.</p>`
    );
    return;
  }

  if (command === '/clear' || command === 'clear') {
    $('#conversationInner').innerHTML = '';
    addMessage('assistant', 'Session cleared. What would you like to do next?');
    return;
  }

  if (command === '/history' || command === 'history') {
    renderHistory();
    switchTab('library');
    return;
  }

  if (command === '/theme' || command === 'theme') {
    toggleTheme();
    addMessage('assistant', 'Appearance updated.');
    return;
  }

  if (command === '/status' || command === 'status' || command === '/health') {
    const row = addMessage(
      'assistant',
      '<p>Checking DropLink service…</p><div class="progress-line"><span></span></div>'
    );

    try {
      const response = await fetch('/api/upload?health=1');
      const data = await response.json();

      row.querySelector('.message-body').innerHTML = response.ok
        ? `<p><strong>DropLink status</strong></p><p>Service responded successfully.</p><pre>${escapeHTML(JSON.stringify(data, null, 2))}</pre>`
        : `<p>Health check returned an error.</p><pre>${escapeHTML(JSON.stringify(data, null, 2))}</pre>`;

    } catch (error) {
      row.querySelector('.message-body').textContent =
        `Could not reach the upload service: ${error.message}`;
    }
    return;
  }

  if (command === '/logout' || command === 'logout') {
    await logoutAdmin();
    addMessage('assistant', 'Admin access has been locked for this browser.');
    return;
  }

  if (command === '/host' || command === 'host') {
    addMessage(
      'assistant',
      'Choose a hosting type: <code>/host file</code>, <code>/host image</code>, or <code>/host video</code>.'
    );
    return;
  }

  addMessage(
    'assistant',
    `I can run the built-in workspace commands, but I do not have an AI model or general-purpose shell connected. Try <code>/help</code> to see available commands.`
  );
}

async function startHosting(category) {
  state.pendingCategory = category;

  if (!state.adminUnlocked) {
    state.pendingUploadAfterLogin = true;
    openAdminModal();
    return;
  }

  if (!state.file) {
    openPicker(category, true);
    return;
  }

  await uploadCurrentFile(category);
}

async function uploadCurrentFile(category) {
  const file = state.file;

  if (!file) {
    toast('Choose a file first.', 'error');
    return;
  }

  if (!state.adminUnlocked) {
    state.pendingCategory = category;
    state.pendingUploadAfterLogin = true;
    openAdminModal();
    return;
  }

  const maxBytes = 4 * 1024 * 1024;

  if (file.size > maxBytes) {
    addMessage(
      'assistant',
      `This file is ${bytesLabel(file.size)}. The current Vercel upload route is limited to about 4 MB per file. DropLink itself may accept larger files, but the Vercel function request limit is smaller. A separate streaming upload backend is needed for large files.`
    );
    return;
  }

  if (category === 'image' && !file.type.startsWith('image/')) {
    addMessage('assistant', 'That file does not appear to be an image. Select an image file or use <code>/host file</code>.');
    return;
  }

  if (category === 'video' && !file.type.startsWith('video/')) {
    addMessage('assistant', 'That file does not appear to be a video. Select a video file or use <code>/host file</code>.');
    return;
  }

  state.busy = true;
  $('#sendButton').disabled = true;

  const status = addMessage(
    'assistant',
    `<p>Uploading <strong>${escapeHTML(file.name)}</strong> to DropLink…</p>
     <div class="progress-line"><span></span></div>
     <p>Keep this page open until the upload finishes.</p>`
  );

  const body = new FormData();
  body.append('file', file, file.name);
  body.append('shorten', 'true');

  try {
    const response = await fetch('/api/upload', {
      method: 'POST',
      body,
      credentials: 'same-origin'
    });

    const raw = await response.text();
    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      data = { message: raw || 'The upload service returned an unreadable response.' };
    }

    if (!response.ok) {
      throw new Error(data.error || data.message || `Upload failed (${response.status}).`);
    }

    const url =
      data.url ||
      data.file_url ||
      data.data?.url ||
      data.data?.file_url ||
      data.result?.url ||
      '';

    const safeUrl = typeof url === 'string' && /^https?:\/\//i.test(url)
      ? url
      : '';

    state.latestUrl = safeUrl;

    const resultHtml = safeUrl
      ? `<div class="result-box">
           <strong>Upload complete</strong>
           <div class="result-link">
             <a href="${escapeHTML(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(safeUrl)}</a>
             <button class="copy-result" data-copy="${escapeHTML(safeUrl)}" aria-label="Copy link">${icon('copy')}</button>
           </div>
         </div>`
      : `<p>Upload completed. Service response:</p><pre>${escapeHTML(JSON.stringify(data, null, 2))}</pre>`;

    status.querySelector('.message-body').innerHTML =
      `<p><strong>${escapeHTML(file.name)}</strong> · ${bytesLabel(file.size)}</p>${resultHtml}`;

    if (safeUrl) {
      state.uploads.unshift({
        name: file.name,
        size: file.size,
        type: category,
        url: safeUrl,
        createdAt: new Date().toISOString()
      });

      state.uploads = state.uploads.slice(0, 30);
      saveUploads();
      toast('Your file has been hosted.', 'success');
    }

    clearAttachment();

  } catch (error) {
    status.querySelector('.message-body').innerHTML =
      `<p><strong>Upload failed.</strong></p>
       <p>${escapeHTML(error.message)}</p>
       <p>Check your admin session, API key configuration and file size.</p>`;

    toast(error.message, 'error');

  } finally {
    state.busy = false;
    $('#sendButton').disabled = false;
  }
}

function renderHistory() {
  const list = $('#historyList');

  if (!state.uploads.length) {
    list.innerHTML = '<div class="empty-state">No hosted files yet. Your uploaded links will appear here.</div>';
    return;
  }

  list.innerHTML = state.uploads.map((item) =>
    `<div class="history-item">
       <div class="history-file">${icon(item.type === 'image' ? 'image' : item.type === 'video' ? 'video' : 'file')}</div>
       <div class="history-meta">
         <strong>${escapeHTML(item.name)}</strong>
         <span>${escapeHTML(item.type)} · ${bytesLabel(Number(item.size)||0)} · ${escapeHTML(formatDate(item.createdAt))}</span>
       </div>
       <div class="history-actions">
         <button class="mini-button" data-copy="${escapeHTML(item.url)}">Copy link</button>
         <a class="mini-button" href="${escapeHTML(item.url)}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;text-decoration:none">Open</a>
       </div>
     </div>`
  ).join('');
}

function toggleTheme() {
  const dark = document.body.classList.toggle('dark');

  try {
    localStorage.setItem('klyro_theme', dark ? 'dark' : 'light');
  } catch {}

  $('#themeToggle').innerHTML =
    `${icon(dark ? 'sun' : 'moon')}Appearance<span class="side-end">${dark ? 'Dark' : 'Light'}</span>`;
}

function loadTheme() {
  try {
    const dark = localStorage.getItem('klyro_theme') === 'dark';
    document.body.classList.toggle('dark', dark);

    $('#themeToggle').innerHTML =
      `${icon(dark ? 'sun' : 'moon')}Appearance<span class="side-end">${dark ? 'Dark' : 'Light'}</span>`;
  } catch {}
}

async function submitAdmin(event) {
  event.preventDefault();

  const password = $('#adminPassword').value;
  const button = $('#adminSubmit');

  button.disabled = true;
  button.textContent = 'Checking…';
  $('#adminError').classList.add('hidden');

  try {
    const response = await fetch('/api/admin', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      credentials: 'same-origin',
      body: JSON.stringify({action:'login', password})
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Could not unlock admin access.');
    }

    state.adminUnlocked = true;
    updateAdminState();
    closeAdminModal();
    toast('Admin access unlocked.', 'success');

    if (state.pendingUploadAfterLogin && state.pendingCategory) {
      const category = state.pendingCategory;
      state.pendingUploadAfterLogin = false;

      if (state.file) await uploadCurrentFile(category);
      else openPicker(category, true);
    }

  } catch (error) {
    $('#adminError').textContent = error.message;
    $('#adminError').classList.remove('hidden');

  } finally {
    button.disabled = false;
    button.textContent = 'Unlock workspace';
  }
}

function setupVoice() {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    toast('Voice input is not supported in this browser.');
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  $('#voiceButton').classList.add('is-busy');

  recognition.onresult = (event) => {
    $('#commandInput').value = event.results[0][0].transcript;
    $('#commandInput').focus();
  };

  recognition.onerror = () => toast('Voice input could not be started.');
  recognition.onend = () => $('#voiceButton').classList.remove('is-busy');

  try {
    recognition.start();
  } catch {
    $('#voiceButton').classList.remove('is-busy');
  }
}

document.addEventListener('click', async (event) => {
  const copyButton = event.target.closest('[data-copy]');

  if (copyButton) {
    const value = copyButton.dataset.copy;

    try {
      await navigator.clipboard.writeText(value);
      toast('Link copied.', 'success');
    } catch {
      toast('Clipboard access is unavailable in this browser.', 'error');
    }
    return;
  }

  const hostButton = event.target.closest('[data-host]');

  if (hostButton) {
    await startHosting(hostButton.dataset.host);
    return;
  }

  const commandButton = event.target.closest('[data-command]');

  if (commandButton) {
    $('#commandInput').value = commandButton.dataset.command;
    $('#commandInput').focus();
    return;
  }

  const tabButton = event.target.closest('[data-tab]');

  if (tabButton) switchTab(tabButton.dataset.tab);
});

$('#menuButton').addEventListener('click', openSidebar);
$('#closeSidebar').addEventListener('click', closeSidebar);
$('#sidebarScrim').addEventListener('click', closeSidebar);

$('#brandHome').addEventListener('click', () => switchTab('home'));

$('#newSession').addEventListener('click', () => {
  $('#conversationInner').innerHTML = '';
  clearAttachment();
  $('#commandInput').value = '';
  switchTab('home');
  toast('New session started.');
});

$('#sendButton').addEventListener('click', handleSend);

$('#commandInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    handleSend();
  }
});

$('#attachButton').addEventListener('click', () => openPicker(null, false));
$('#removeAttachment').addEventListener('click', clearAttachment);

$('#filePicker').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  setAttachment(file);

  const category = state.pendingCategory;
  const autoUpload = state.pendingUploadAfterLogin;
  state.pendingUploadAfterLogin = false;

  if (autoUpload && category && state.adminUnlocked) {
    showConversation();
    addMessage('user', `Selected ${escapeHTML(file.name)} for ${category} hosting.`);
    await uploadCurrentFile(category);
  } else {
    toast('File attached. Enter a hosting command to upload.');
  }
});

$('#themeToggle').addEventListener('click', toggleTheme);

$('#adminOpen').addEventListener('click', async () => {
  if (state.adminUnlocked) {
    if (confirm('Lock admin access on this browser?')) await logoutAdmin();
  } else {
    openAdminModal();
  }
});

$('#closeAdminModal').addEventListener('click', closeAdminModal);

$('#adminModal').addEventListener('click', (event) => {
  if (event.target === $('#adminModal')) closeAdminModal();
});

$('#adminForm').addEventListener('submit', submitAdmin);
$('#voiceButton').addEventListener('click', setupVoice);

$('#docsTool').addEventListener('click', () => {
  switchTab('conversation');
  addMessage(
    'assistant',
    `<p><strong>Klyro command guide</strong></p>
     <p>
     <code>/host file</code> — upload a file<br>
     <code>/host image</code> — upload an image<br>
     <code>/host video</code> — upload a video<br>
     <code>curl https://api.github.com</code> — send a public HTTPS GET request<br>
     <code>/status</code> — check DropLink service<br>
     <code>/history</code> — view upload history<br>
     <code>/theme</code> — switch appearance<br>
     <code>/clear</code> — clear this session<br>
     <code>/logout</code> — lock admin access
     </p>`
  );
});

setGreeting();
loadTheme();
checkAdmin();
