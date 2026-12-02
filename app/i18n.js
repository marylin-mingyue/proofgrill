const storageKey = 'tcs-study-language';
let language = 'zh';
try { if (localStorage.getItem(storageKey) === 'en') language = 'en'; } catch {}

const english = new Map(`
ProofGrill · PDF 阅读|ProofGrill · PDF reader
打开 Blackboard|Open Blackboard
连接 iPad|Connect iPad
用 iPad 相机扫码，然后点「连接」。两台设备需在同一个 Wi-Fi。|Scan with the iPad Camera, then tap Connect. Use the same Wi-Fi on both devices.
iPad 配对二维码|iPad pairing QR code
首次连接？安装证书|First connection? Install the certificate
下载证书并通过隔空投送发到 iPad。在「设置 → 已下载描述文件」安装，再到「通用 → 关于本机 → 证书信任设置」信任 Myerson iPad HTTPS Root。|Download and AirDrop the certificate to your iPad. Install it under Settings → Profile Downloaded, then trust Myerson iPad HTTPS Root under General → About → Certificate Trust Settings.
下载证书|Download certificate
手动连接|Connect manually
在 iPad 的 Safari 打开这个地址，输入下方配对码。|Open this address in Safari on your iPad and enter the code below.
获取新二维码|Get a new QR code
上传 PDF|Upload PDF
选择另一个 PDF|Choose another PDF
搜索文献|Search library
文件夹颜色|Folder color
返回文献库|Back to library
背景音乐|Background audio
返回上传页|Back to library
同步这篇论文|Sync this paper
这篇论文已同步到 Mac|This paper is synced to the Mac
论文在此设备，等待同步到 Mac|Paper saved here, waiting to sync to the Mac
同步支持不超过 64 MB 的 PDF|Sync supports PDFs up to 64 MB
本机已保存，等待同步|Saved here, waiting to sync
有笔记过大，已保存在本机|A note is too large to sync and is saved here
同步到 Mac 中…|Syncing to the Mac…
已同步到 Mac|Synced to the Mac
同时编辑的副本|Copy from a simultaneous edit
PDF 阅读区|PDF reader
阅读控制|Reading controls
上一页|Previous page
页码|Page number
下一页|Next page
问号|Questions
PDF 批注|PDF annotations
选字模式|Select text
画笔批注|Annotate with pen
擦除批注|Erase annotations
撤销批注|Undo annotation
缩小|Zoom out
恢复适宽|Fit page width
适宽|Fit width
放大|Zoom in
正在打开 PDF…|Opening PDF…
PDF 正文|PDF page
证明路线图|Proof roadmap
收起路线图|Close roadmap
重新生成|Generate again
切换主结果|Switch main result
问这段|Ask about this passage
先记个问号|Save a question
← 返回阅读位置|← Back to reading position
解释这行|Explain this line
收起解释|Close explanation
移除解释|Remove explanation
快速提问|Quick questions
这段在做什么|What does this step do?
翻译|Translate
给一步提示|Give me one hint
你想问这段什么|Your question about this passage
你想问这段什么？|What would you like to ask?
提问|Ask
定位原文|Find in PDF
记下的问号|Saved questions
收起问号列表|Close saved questions
这里的问号都已移除。|There are no saved questions here.
← 回原文|← Back to paper
练习方式|Practice mode
自选证明目标|Choose my proof goal
请导师出题|Get a problem from the tutor
上传练习材料|Upload practice material
题目出处|Problem source
再想一步|Try a variation
这些页没有可用于出题的文字。请选择有文字的页。|These pages do not have usable text. Select pages with readable text.
材料还不足以支持一道能核对的证明题。请选择其他页或调整目标。|These excerpts do not support a verifiable exercise. Change the page range or the goal.
这道题未通过材料与证明检查。请选择其他页或调整目标。|This problem could not be verified from the material. Change the page range or the goal.
另一台设备刚刚更新了这道题，请再试一次。|Another device updated this exercise. Try again.
导师没有返回可用的练习。|The tutor could not prepare a usable exercise.
结束会话|End meeting
查看会话结算|View meeting results
本次练习完成|Practice complete
思路回顾|Reasoning recap
导师提问|Tutor questions
这次导师没有提问。|The tutor didn’t ask any questions this time.
返回白板|Back to whiteboard
重试结算|Retry review
证明范围|Proof scope
起始页|First page
结束页|Last page
证明目标|Proof goal
写下这次要证明什么|What do you want to prove?
这篇文献的笔记|Notes for this paper
返回阅读|Back to reading
返回设置|Back to setup
白板工具|Whiteboard tools
书写工具|Writing tools
画笔|Pen
橡皮|Eraser
套索|Lasso
套索 · 圈出笔迹，再拖动|Lasso · Circle ink and drag
允许手指书写|Allow finger writing
Pencil 优先|Pencil only
画笔颜色|Pen color
墨黑|Black
蓝色|Blue
绿色|Green
红色|Red
撤销笔迹|Undo stroke
导师和资料|Tutor and materials
开始对话|Start conversation
对话开启时，导师会参考你的口述和白板笔迹。|While the conversation is on, the tutor uses your speech and handwritten work.
朗读导师回复|Read tutor replies aloud
关闭朗读|Mute tutor
打字提问|Type a question
给我一步提示|Give me one hint
白板资料|Board materials
完成证明|Finish proof
导出 PDF|Export PDF
用 Apple Pencil、触摸或鼠标书写|Write with Apple Pencil, touch, or mouse
可滚动的白板|Scrollable Blackboard
选择会话回顾|Choose a session review
试做示例|Try a sample proof
导师回顾|Tutor review
查看导师回顾|View tutor reviews
导师回顾完成后将导出 PDF…|The PDF will export after the tutor review…
在这里写下你的第一步|Write your first step here
圈出笔迹，再拖动|Circle ink, then drag
重画|Replay drawing
关闭导师绘图|Close tutor drawing
重播语音|Replay voice
收起字幕|Dismiss captions
上一条回复|Last reply
清除红圈|Clear red circles
写下这一步，或直接提问|Write a step or ask a question
送出问题|Send question
取消等待|Cancel
关闭资料|Close materials
已添加的资料|Attached materials
添加讲义或笔记，导师会参考相关段落。|Attach a handout or notes so the tutor can use relevant passages.
添加资料|Add materials
PDF、TXT、Markdown · 单份 20 MB|PDF, TXT, Markdown · 20 MB per file
资料列表|Materials list
打开原文件|Open original
设置|Settings
文献库|Library
全部论文|All papers
未分类|Unfiled
文件夹|Folders
新建文件夹|New folder
重命名文件夹|Rename folder
搜索论文|Search papers
没有符合条件的论文。|No papers match.
这个文件夹还没有论文。|This folder is empty.
名称|Name
保存|Save
取消|Cancel
画笔设置|Pen settings
粗细|Width
颜色|Color
完成|Done
Codex 导师尚未连接到这台 Mac。|The Codex tutor is not connected to this Mac.
Codex 暂时未能回复，请稍后重试。|Codex did not respond. Try again in a moment.
Codex 正在回答其他问题，请稍后重试。|Codex is busy with other questions. Please try again.
Mac 未能转写这段录音。|The Mac could not transcribe this recording.
开始书写|Start writing
开始|Start
暂停对话|Pause conversation
继续对话|Resume conversation
跳过板书|Skip drawing
重试|Retry
正在检查 Codex 连接…|Connecting to Codex…
请在运行 Codex 的 Mac 上打开本地预览以使用导师。|Open the private preview connected to your Mac to use the tutor.
已收到导师回复|Tutor replied
这次没有收到提示|No hint came through
已读，可以继续写|You can keep writing
已收到口头回复，后续内容未完成。|The spoken answer arrived. The rest could not be completed.
导师回复中断|The tutor's reply was interrupted
手指可写|Finger writing enabled
保存中…|Saving…
已随文献保存|Saved with the paper
保存失败，可导出 PDF|Could not save. You can export the PDF.
已完成|Finished
草稿|Draft
未能读取白板资料，请重新打开页面。|Could not load materials. Reopen this page to try again.
在 Safari 使用语音，或点「打字」。|Use voice in Safari or type a question.
结束页要在起始页之后或与起始页相同。|The last page must come at or after the first.
← 返回上传|← Back to library
← 返回阅读|← Back to reading
对话已暂停|Conversation paused
打开朗读|Unmute tutor
已跳过这次板书|Drawing skipped
已取消等待|Request canceled
正在打开麦克风…|Opening the microphone…
语音无法启动。请在 Safari 重试，或点「打字」。|Could not start voice. Try Safari or type a question.
正在听|Listening
正在转写…|Transcribing…
麦克风未获授权。请在 Safari 允许使用麦克风。|Microphone access is disabled. Allow access in Safari.
Mac 转写中断。点「继续对话」重试，或打字。|Transcription stopped. Resume conversation to retry or type a question.
语音连接中断。点「继续对话」重试，或打字。|Voice disconnected. Resume conversation to retry or type a question.
语音暂未连上。可以重试或打字。|Voice is unavailable. Try again or type a question.
此浏览器未能开启语音。可以在 Safari 重试，或打字。|This browser could not start voice. Try Safari or type a question.
正在准备朗读…|Preparing audio…
导师在说话，麦克风暂歇|Tutor speaking · Microphone paused
朗读未成功，可以点字幕上的「重播」。|Audio did not play. Tap Replay on the caption to try again.
式 (2)–(4) · 第 4–5 页|Equations (2)–(4) · Pages 4–5
式 (2) 和 (3) · 第 4–5 页|Equations (2) and (3) · Pages 4–5
只练式 (4) · 第 5 页|Equation (4) · Page 5
式 (7) · 第 6 页|Equation (7) · Page 6
自定页码和目标|Custom pages and goal
从两条诚实报价约束推出，固定其他人报价时，提高报价不会减少分配。|Use the two truthful-bidding constraints to show that increasing a bid cannot reduce allocation when the other bids stay fixed.
从真实估值出发，写出两种估值下的诚实报价约束，并指出它们分别限制哪一边的付款差。|Write the truthful-bidding constraint for each valuation, then identify which side of the payment difference each bounds.
从式 (4) 的付款差上下界推出分配规则的单调性。|Use the bounds on payment differences in Equation (4) to prove allocation monotonicity.
由付款的导数和零报价时的付款条件写出式 (7)，说明积分变量和上下限。|Derive Equation (7) from the payment derivative and the payment at zero, explaining the variable and integration limits.
白板|Whiteboard
请打开白板并重新配对。|Open the whiteboard and pair with your Mac again.
不支持此请求方法。|This request method is unsupported.
请从 ProofGrill 页面发起请求。|Send your request from ProofGrill.
需要使用 JSON 提交问题。|Submit your question as JSON.
材料过长。|The material is too long.
无法读取请求。|The request could not be read.
问题过长。|The question is too long.
无法识别此访问地址。|This access address is unknown.
无法识别此请求地址。|This request address is unknown.
白板服务暂时遇到错误。|The whiteboard service encountered an error.
本地 PDF|Local PDF
自由白板|Free whiteboard
这一页未能打开，可以尝试翻到下一页。|This page could not be opened. Try the next page.
这份 PDF 有密码保护。请打开已解锁的副本。|This PDF is password protected. Open an unlocked copy.
未能打开 PDF。返回后可以重试或选择另一份文件。|Could not open this PDF. Go back to retry or choose a different file.
正在从原文找 Setting、关键引理和主定理…|Finding the setting, key lemmas, and main theorem…
这份 PDF 没有足够的可提取文字来生成路线图。|This PDF does not contain enough extractable text to build a roadmap.
路线图暂时无法生成。|The roadmap could not be generated.
当前选到的原文不足以确定一条可靠的证明路线。|The selected text does not establish a reliable proof route.
请重新选择原来的 PDF。|Please select the original PDF again.
已记下|Saved
先写下问题，稍后再问|Write your question to revisit later
问号暂时无法移除|Could not remove the question
问号已移除|Question removed
浏览器暂时无法保存问号|This browser could not save the question
已记下。想问时，点行边的问号。|Saved. Tap the question mark in the margin when you’re ready.
选一句或一小段即可。请把选区缩短到 550 字符以内。|Select a sentence or short passage of up to 550 characters.
Codex 助教|Codex tutor
生成内容请对照原文核验。|Check generated answers against the original text.
重试回答|Try again
已返回原来的阅读位置|Returned to the previous reading position
正在结合原文准备解释…|Preparing an explanation from the paper…
无法读取 PDF 页面图像。|Could not read the PDF page image.
未能读取划线区域。|Could not read the selected area.
Codex 暂时未能回答。|Codex could not answer this time.
Codex 回复还未完成，连接已中断。|The connection dropped before Codex finished its reply.
这次改动暂未保存|This change could not be saved
资料未能移除，请重试。|Could not remove the material. Please try again.
移除资料|Remove material
移除|Remove
PDF 需要密码，请先解锁。|Unlock the PDF before attaching it.
资料未能保存，请重试。|Could not save the materials. Please try again.
支持 PDF、TXT 和 Markdown。|PDF, TXT, and Markdown are supported.
单份资料最多 20 MB。|Each file can be up to 20 MB.
资料文字太长，请拆成几份。|This file has too much text. Split it into smaller files.
没有可提取的文字。扫描件请先做 OCR。|No extractable text. Run OCR on the scanned file first.
文件没有文字。|The file contains no text.
模拟答辩|Mock Defense
← 返回文献库|← Library
研究领域|Research field
回答语言|Answer language
普通话|Mandarin
例如：理论计算机科学、图算法|For example: theoretical computer science, graph algorithms
主讲材料（PowerPoint、PDF 或 Word）|Presentation material (PowerPoint, PDF, or Word)
补充材料（可选）|Supporting materials (optional)
进入陈述|Enter presentation
答辩笔记|Defense notes
结束答辩|End defense
页面导航|Page navigation
开启麦克风|Enable microphone
暂停麦克风|Pause microphone
开启听筒|Enable audio
关闭听筒|Mute audio
讲完了|Finished presenting
返回答辩首页|Back to defense setup
打印／存为 PDF|Print / Save as PDF
重试生成回顾|Retry review
`.trim().split('\n').map(row => row.split('|')));

export function uiLanguage() { return language; }
export function t(zh, en = english.get(zh)) { return language === 'en' ? en ?? zh : zh; }
export function pageLabel(page) { return t('第 ' + page + ' 页', 'Page ' + page); }

const bindings = [];
export function bindInterface() {
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const raw = node.data;
    const copy = raw.trim();
    if (english.has(copy)) bindings.push(() => { node.data = raw.replace(copy, t(copy)); });
  }
  for (const element of document.querySelectorAll('[title], [placeholder], [aria-label], [alt]')) {
    for (const attribute of ['title', 'placeholder', 'aria-label', 'alt']) {
      const copy = element.getAttribute(attribute);
      if (english.has(copy)) bindings.push(() => element.setAttribute(attribute, t(copy)));
    }
  }
  update();
}

function update() {
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  for (const apply of bindings) apply();
}

export function setUiLanguage(next) {
  if (next === language || !['zh', 'en'].includes(next)) return;
  language = next;
  try { localStorage.setItem(storageKey, language); } catch {}
  update();
  window.dispatchEvent(new Event('study-language'));
}
