import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { defenseOfficeTypes } from '../app/defense-formats.js';

const run = promisify(execFile);
const limit = 25 * 1024 * 1024;
const extensionByType = new Map(Object.entries(defenseOfficeTypes).map(([extension, mime]) => [mime, extension]));
let converting = false;

function fail(status, en, zh) {
  return Object.assign(new Error(en), { status, zh });
}

async function executable() {
  if (process.env.PAPER_LAB_SOFFICE) return process.env.PAPER_LAB_SOFFICE;
  const mac = '/Applications/LibreOffice.app/Contents/MacOS/soffice';
  try { await access(mac); return mac; } catch { return 'soffice'; }
}

export async function convertDefenseSlides(req, signal) {
  const extension = extensionByType.get(req.headers['content-type']);
  if (!extension) throw fail(415, 'Choose a PowerPoint or Word file.', '请选择 PowerPoint 或 Word 文件。');
  if (converting) throw fail(429, 'Another file is being converted. Try again shortly.', '另一份文件正在转换，请稍后再试。');
  converting = true;
  let directory;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > limit) throw fail(413, 'Files must be 25 MB or smaller.', '文件大小不能超过 25 MB。');
      chunks.push(chunk);
    }
    const input = Buffer.concat(chunks, length);
    const signature = extension.endsWith('x') ? '504b0304' : 'd0cf11e0a1b11ae1';
    if (!input.subarray(0, signature.length / 2).equals(Buffer.from(signature, 'hex'))) {
      throw fail(422, 'Could not read this Office file. Check its format and try again.', '无法读取这个 Office 文件，请检查格式后重试。');
    }
    directory = await mkdtemp(join(tmpdir(), 'paper-lab-defense-'));
    const profile = join(directory, 'profile');
    const file = join(directory, 'document.' + extension);
    const filter = extension.startsWith('doc') ? 'pdf:writer_pdf_Export' : 'pdf:impress_pdf_Export';
    await mkdir(join(profile, 'user'), { recursive: true });
    await writeFile(join(profile, 'user', 'registrymodifications.xcu'), `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Impress/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
</oor:items>`);
    await writeFile(file, input, { mode: 0o600 });
    try {
      await run(await executable(), ['-env:UserInstallation=' + pathToFileURL(profile).href, '--headless',
        '--norestore', '--convert-to', filter, '--outdir', directory, file],
      { timeout: 45000, maxBuffer: 128000, signal });
    } catch (error) {
      if (error.code === 'ENOENT') throw fail(503, 'Install LibreOffice on the Mac to open PowerPoint and Word files, or upload a PDF.', '请在 Mac 安装 LibreOffice 以打开 PowerPoint 和 Word 文件，也可以上传 PDF。');
      throw fail(422, 'File conversion failed. Try exporting it to PDF.', '文件转换失败，请尝试导出 PDF。');
    }
    const output = join(directory, 'document.pdf');
    const fileInfo = await stat(output).catch(() => null);
    const pdf = fileInfo?.isFile() && fileInfo.size <= limit ? await readFile(output) : null;
    if (!pdf || pdf.length > limit || pdf.subarray(0, 5).toString() !== '%PDF-') {
      throw fail(422, 'File conversion produced no usable PDF. Try exporting it to PDF.', '转换未生成可用的 PDF，请尝试手动导出 PDF。');
    }
    return pdf;
  } finally {
    converting = false;
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
