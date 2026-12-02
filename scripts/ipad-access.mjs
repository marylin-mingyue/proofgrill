import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID, timingSafeEqual, X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import qrcode from 'qrcode-generator';

const rootName = 'Myerson iPad HTTPS Root';
const cookieName = '__Host-myerson-ipad';
const profileId = 'local.myerson.ipad-https';
const sessionLifetime = 30 * 24 * 60 * 60;
const codeLifetime = 15 * 60 * 1000;

const scanScript = `
const token = new URLSearchParams(location.hash.slice(1)).get('code');
if (token && /^[A-F0-9]{12}$/.test(token)) {
  history.replaceState(null, '', location.pathname + location.search);
  const input = document.getElementById('code');
  input.value = token;
  input.type = 'hidden';
  document.getElementById('code-label').hidden = true;
  document.getElementById('manual-instructions').hidden = true;
  document.getElementById('scan-instructions').hidden = false;
}
`;
const scanScriptHash = createHash('sha256').update(scanScript).digest('base64');

const run = (file, args) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function privateIPv4(address) {
  return /^10\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(address);
}

function localNetwork() {
  const route = run('/sbin/route', ['-n', 'get', 'default']);
  const device = route.match(/\binterface:\s+(\S+)/)?.[1];
  const address = networkInterfaces()[device]?.find(entry => entry.family === 'IPv4' && privateIPv4(entry.address))?.address;
  if (!address) throw new Error('iPad access requires a private IPv4 address on the Mac’s active network.');
  const hostname = run('/usr/sbin/scutil', ['--get', 'LocalHostName']).toLowerCase() + '.local';
  if (!/^[a-z\d][a-z\d-]{0,62}\.local$/.test(hostname)) throw new Error('The Mac needs a valid local hostname.');
  return { address, hostname };
}

function profile(root) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadType</key><string>Configuration</string>
  <key>PayloadIdentifier</key><string>${profileId}</string>
  <key>PayloadUUID</key><string>${randomUUID()}</string>
  <key>PayloadVersion</key><integer>1</integer>
  <key>PayloadDisplayName</key><string>Myerson iPad HTTPS</string>
  <key>PayloadDescription</key><string>Trusts the certificate for the Myerson whiteboard on your Mac.</string>
  <key>PayloadContent</key>
  <array><dict>
    <key>PayloadType</key><string>com.apple.security.root</string>
    <key>PayloadIdentifier</key><string>${profileId}.root</string>
    <key>PayloadUUID</key><string>${randomUUID()}</string>
    <key>PayloadVersion</key><integer>1</integer>
    <key>PayloadDisplayName</key><string>${rootName}</string>
    <key>PayloadContent</key><data>${root.raw.toString('base64')}</data>
  </dict></array>
</dict>
</plist>
`;
}

function createCertificates(directory, address, hostname) {
  const scratch = mkdtempSync(resolve(directory, 'create-'));
  const rootKey = resolve(scratch, 'ca-key.pem');
  const root = resolve(scratch, 'ca.pem');
  const key = resolve(scratch, 'server-key.pem');
  const cert = resolve(scratch, 'server.pem');
  const csr = resolve(scratch, 'server.csr');
  const config = resolve(scratch, 'certificate.cnf');
  try {
    writeFileSync(config, `[req]
distinguished_name = dn
[dn]
[ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
[server]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:${hostname},IP:${address}
authorityKeyIdentifier = keyid
subjectKeyIdentifier = hash
`, { mode: 0o600 });
    run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '365',
      '-config', config, '-extensions', 'ca', '-subj', '/CN=' + rootName, '-keyout', rootKey, '-out', root]);
    run('openssl', ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256',
      '-subj', '/CN=' + hostname, '-keyout', key, '-out', csr]);
    run('openssl', ['x509', '-req', '-sha256', '-days', '180', '-in', csr, '-CA', root, '-CAkey', rootKey,
      '-set_serial', '0x' + randomBytes(16).toString('hex'), '-extfile', config, '-extensions', 'server', '-out', cert]);
    for (const [source, name] of [[key, 'server-key.pem'], [cert, 'server.pem'], [root, 'root.pem']]) {
      writeFileSync(resolve(directory, name), readFileSync(source), { mode: 0o600 });
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function readIdentity(directory) {
  const cert = readFileSync(resolve(directory, 'server.pem'));
  const root = new X509Certificate(readFileSync(resolve(directory, 'root.pem')));
  const key = readFileSync(resolve(directory, 'server-key.pem'));
  return { cert, root, key, leaf: new X509Certificate(cert) };
}

function sameSecret(supplied, expected) {
  const value = Buffer.from(supplied ?? '');
  return value.length === expected.length && timingSafeEqual(value, expected);
}

function afterPair(value, origin) {
  if (!value?.startsWith('/') || value.startsWith('//')) return '/';
  const url = new URL(value, origin);
  return url.origin === origin && ['/', '/voice.html', '/proof.html'].includes(url.pathname)
    ? url.pathname + url.search : '/';
}

function pairPage(message, destination, english) {
  const copy = (zh, en) => english ? en : zh;
  return `<!doctype html>
<html lang="${copy('zh-CN', 'en')}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${copy('连接 Mac · ProofGrill', 'Connect Mac · ProofGrill')}</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:24px;min-height:100vh;display:grid;place-items:center;background:#f5f4ee;color:#263c31;font:16px/1.6 system-ui}
html:lang(zh) body{font-family:"Songti SC",SimSun,"Noto Serif CJK SC",serif}
main{width:min(100%,390px);background:#fffef9;border:1px solid #dce4d8;border-radius:16px;padding:28px}
h1{font-size:26px;line-height:1.3;margin:0 0 12px}p{margin:0 0 20px}label,input,button{display:block;width:100%}
input,button{font:inherit;padding:10px 12px;border-radius:8px;min-height:44px}
input{margin:6px 0 14px;border:1px solid #a9b9ac;letter-spacing:.08em;color:#263c31;background:white}
button{border:0;background:#315a43;color:white;font-weight:600}input:focus-visible,button:focus-visible{outline:2px solid #315a43;outline-offset:2px}[hidden]{display:none!important}
small{display:block;margin-top:14px;color:#8b3430}
</style></head>
<body><main><h1>${copy('连接到 Mac', 'Connect to your Mac')}</h1>
<p id="manual-instructions">${copy('输入 Mac 上显示的配对码。', 'Enter the pairing code shown on your Mac.')}</p>
<p id="scan-instructions" hidden>${copy('确认后即可在这台 iPad 上打开文献库。', 'Confirm to open your library on this iPad.')}</p>
<form method="post" action="/pair"><label id="code-label" for="code">${copy('配对码', 'Pairing code')}</label>
<input type="hidden" name="next" value="${encodeURIComponent(destination)}">
<input id="code" name="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="22" required>
<button type="submit">${copy('连接', 'Connect')}</button></form>
${message ? '<small role="alert">' + message + '</small>' : ''}
</main><script>${scanScript}</script></body></html>`;
}

export function createIpadAccess(port) {
  const { address, hostname } = localNetwork();
  const directory = resolve(import.meta.dirname, '../.ipad-preview');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  let identity;
  try {
    identity = readIdentity(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!identity || !identity.leaf.checkHost(hostname) || Date.parse(identity.leaf.validTo) <= Date.now()) {
    createCertificates(directory, address, hostname);
    identity = readIdentity(directory);
  }
  const profilePath = resolve(directory, 'Myerson-iPad-HTTPS.mobileconfig');
  writeFileSync(profilePath, profile(identity.root), { mode: 0o600 });
  const names = [hostname, ...(identity.leaf.checkIP(address) ? [address] : [])];
  const origins = names.map(name => `https://${name}:${port}`);

  const sessionPath = resolve(directory, 'paired-' + port + '.json');
  const digest = value => createHash('sha256').update(value).digest('hex');
  let session;
  try {
    const saved = JSON.parse(readFileSync(sessionPath, 'utf8'));
    if (saved.hostname === hostname && /^[a-f0-9]{64}$/.test(saved.digest) && Number.isFinite(saved.expiresAt)) session = saved;
  } catch {}
  let code;
  let expiresAt;
  let usedCode;

  function issueCode() {
    code = Buffer.from(randomBytes(6).toString('hex').toUpperCase());
    expiresAt = Date.now() + codeLifetime;
    usedCode = false;
  }
  issueCode();

  const displayCode = () => code.toString().match(/.{4}/g).join('-');

  function pairingDetails() {
    if (usedCode || expiresAt <= Date.now()) issueCode();
    const qr = qrcode(0, 'M');
    qr.addData(origins[0] + '/pair#code=' + code.toString());
    qr.make();
    return {
      url: origins[0] + '/pair',
      code: displayCode(),
      expiresAt,
      qr: 'data:image/svg+xml,' + encodeURIComponent(qr.createSvgTag({ scalable: true }))
    };
  }

  function authorized(req) {
    const value = req.headers.cookie?.split(';').map(item => item.trim())
      .find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    return Boolean(session && session.expiresAt > Date.now() && /^[a-f0-9]{64}$/.test(value ?? '') &&
      sameSecret(digest(value), Buffer.from(session.digest)));
  }

  function pairDevice() {
    const token = randomBytes(32).toString('hex');
    const record = { hostname, digest: digest(token), expiresAt: Date.now() + 1000 * sessionLifetime };
    const temporary = sessionPath + '.' + randomUUID();
    try {
      writeFileSync(temporary, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
      renameSync(temporary, sessionPath);
      session = record;
      return token;
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  const pairHeaders = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; script-src 'sha256-" + scanScriptHash +
      "'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  };

  async function pair(req, res, url) {
    const { origin } = url;
    const english = /^en(?:[-,;]|$)/i.test(req.headers['accept-language'] ?? '');
    const copy = (zh, en) => english ? en : zh;
    function showPair(status, message = '', destination = '/') {
      res.writeHead(status, pairHeaders);
      res.end(pairPage(message, destination, english));
    }
    if (req.method === 'GET') {
      const destination = afterPair(url.searchParams.get('next'), origin);
      if (!authorized(req)) return showPair(200, '', destination);
      res.writeHead(303, { ...pairHeaders, 'Location': destination });
      return res.end();
    }
    if (req.method !== 'POST' || req.headers.origin !== origin ||
        req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return showPair(403, copy('请从白板配对页提交。', 'Submit the code from this pairing page.'));
    }
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1200) return showPair(413, copy('配对请求过长。', 'The pairing request is too long.'));
    }
    const data = new URLSearchParams(body);
    const submitted = data.get('code')?.replace(/[-\s]/g, '').toUpperCase();
    let destination = '/';
    try { destination = afterPair(decodeURIComponent(data.get('next') ?? ''), origin); } catch {}
    if (usedCode || expiresAt <= Date.now()) return showPair(409, copy('这次配对已失效。请在 Mac 上重新打开「连接 iPad」。', 'This pairing link has expired. Reopen Connect iPad on your Mac.'), destination);
    if (!sameSecret(submitted, code)) return showPair(401, copy('配对码不正确，请检查 Mac 上显示的代码。', 'That code did not match. Check the code on the Mac.'), destination);

    let token;
    try { token = pairDevice(); }
    catch { return showPair(503, copy('Mac 暂时无法保存配对，请稍后重试。', 'The Mac could not save the pairing. Try again.'), destination); }
    usedCode = true;
    res.writeHead(303, {
      ...pairHeaders,
      'Location': destination,
      'Set-Cookie': `${cookieName}=${token}; Path=/; Max-Age=${sessionLifetime}; Secure; HttpOnly; SameSite=Strict`
    });
    res.end();
  }

  return {
    address, origins, profilePath, pair,
    tls: { cert: identity.cert, key: identity.key, minVersion: 'TLSv1.2' },
    code: displayCode(),
    authorized, pairingDetails
  };
}
