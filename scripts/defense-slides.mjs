import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const limit = 25 * 1024 * 1024;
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
  const extension = { 'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx' }[req.headers['content-type']];
  if (!extension) throw fail(415, 'Choose a PPT or PPTX file.', '请选择 PPT 或 PPTX 文件。');
  if (converting) throw fail(429, 'A presentation is already being converted. Try again shortly.', '另一份幻灯片正在转换，请稍后再试。');
  converting = true;
  let directory;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > limit) throw fail(413, 'Presentations must be 25 MB or smaller.', '幻灯片大小不能超过 25 MB。');
      chunks.push(chunk);
    }
    const input = Buffer.concat(chunks, length);
    const signature = extension === 'pptx' ? '504b0304' : 'd0cf11e0a1b11ae1';
    if (!input.subarray(0, signature.length / 2).equals(Buffer.from(signature, 'hex'))) {
      throw fail(422, 'This file is not a readable PowerPoint presentation.', '这个文件无法作为 PowerPoint 打开。');
    }
    directory = await mkdtemp(join(tmpdir(), 'paper-lab-slides-'));
    const profile = join(directory, 'profile');
    const file = join(directory, 'slides.' + extension);
    await mkdir(join(profile, 'user'), { recursive: true });
    await writeFile(join(profile, 'user', 'registrymodifications.xcu'), `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Impress/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
</oor:items>`);
    await writeFile(file, input, { mode: 0o600 });
    try {
      await run(await executable(), ['-env:UserInstallation=' + pathToFileURL(profile).href, '--headless',
        '--norestore', '--convert-to', 'pdf:impress_pdf_Export', '--outdir', directory, file],
      { timeout: 45000, maxBuffer: 128000, signal });
    } catch (error) {
      if (error.code === 'ENOENT') throw fail(503, 'Install LibreOffice on the Mac, or upload PDF slides.', '请在 Mac 安装 LibreOffice，或上传导出的 PDF。');
      throw fail(422, 'PowerPoint conversion failed. Try exporting it to PDF.', 'PowerPoint 转换失败，请尝试导出 PDF。');
    }
    const output = join(directory, 'slides.pdf');
    const fileInfo = await stat(output).catch(() => null);
    const pdf = fileInfo?.isFile() && fileInfo.size <= limit ? await readFile(output) : null;
    if (!pdf || pdf.length > limit || pdf.subarray(0, 5).toString() !== '%PDF-') {
      throw fail(422, 'PowerPoint conversion produced no usable PDF.', 'PowerPoint 转换未生成可用的 PDF。');
    }
    return pdf;
  } finally {
    converting = false;
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
