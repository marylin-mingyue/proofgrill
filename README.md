# Paper Lab

<h2 align="center">Teach is Always the Best Way To Learn</h2>

<h2 align="center">寓教于乐</h2>

![An excited learner says “I get it! I get it!” and the tutor replies “I don't think so”](docs/illustrations/proofgrill-tutor-banner.png)

**A place to read theoretical computer science papers and work through their proofs.**

Ask about a line in a PDF, work out a proof by hand on iPad, and have a tutor test the step your argument depends on.

[Quick start](#quick-start) · [iPad setup](#connect-an-ipad)

## Read the paper

Upload a PDF and select the line that stopped you. Ask for an explanation, a translation, or one hint. The reply stays beside the passage, so you can get back to the proof and reopen it from the margin later.

![Selecting a line in a PDF, asking what it does, and returning to the passage](docs/demos/paper-reader.gif)

## Sketch the key idea

The tutor starts with a short answer and draws the part that helps. Ask why vertex D comes later in breadth-first search and the tutor can highlight D on the existing graph.

![The tutor draws a BFS graph and highlights vertex D on a follow-up](docs/demos/tutor-sketch.gif)

## Defend the step

Say **“Grill me on this proof.”** The tutor tests one inference at a time. Finish the meeting to see a five-star review, the reasoning you worked through, and the questions the tutor actually asked.

![Grill me example with simulated speech. The tutor probes the missing inequality in Myerson’s proof and tests strict monotonicity at a winning threshold.](docs/demos/grill-me.gif)

![A BFS proof drill ends with animated stars, a reasoning recap, and the tutor's questions](docs/demos/proof-recap.gif)

*The demos above show the app with an original sample handout and replayed tutor replies.*

### Dive deeper after a proof

Once you complete a proof, the tutor can offer a variation that changes an assumption or tests how far your argument extends. Try it, request one hint if you get stuck, and get feedback on your reasoning.

![Handwritten Independent Set to Vertex Cover proof, followed by the tutor's approximation question and a star counterexample](docs/demos/independent-set-vertex-cover.gif)

## Quick start

The full tutor and iPad workflow use **macOS**, **Node.js 24**, and a **Codex CLI signed in with a ChatGPT account**. The tutor uses that account's Codex access.

```sh
git clone https://github.com/marylin-mingyue/paper-lab.git
cd paper-lab
npm ci
npm start
```

Open the [local library](http://127.0.0.1:8798/) and upload a PDF or open the whiteboard. If you open the repository from Codex, you can also use the included [`$paper-lab` skill](.agents/skills/paper-lab/SKILL.md).

<details>
<summary>Try the reader and whiteboard before connecting a tutor</summary>

```sh
npm run build
node scripts/preview.mjs
```

This mode runs on loopback and supports the library, PDF reading, handwriting, and local notes. Start with `npm start` when you want the AI tutor.

</details>

## Connect an iPad

1. Connect your Mac and iPad to a Wi-Fi network that allows the devices to reach each other.
2. On the Mac, choose **Connect iPad** in the library. For the first connection, download and AirDrop the certificate profile to your iPad. Install it in Settings, then enable full trust for **Myerson iPad HTTPS Root** in Certificate Trust Settings. [Apple’s certificate instructions](https://support.apple.com/en-us/102390)
3. Scan the QR code with the iPad camera and tap **Connect** in Safari. Use Apple Pencil to annotate the paper or write on a proof whiteboard.

Choose **Sync this paper** to make its PDF and whiteboard notes available on both devices. Saved notes include handwriting, red circles, tutor sketches, and the latest meeting review. Keep the Mac awake while the iPad is connected. To accept iPad connections immediately at startup, run `node scripts/preview.mjs --ipad` after building.

<details>
<summary>Voice on iPad</summary>

The iPad sends short recordings to the Mac for transcription. For multilingual local recognition, install `whisper-cpp` and place the model at `.ipad-preview/whisper-multilingual.bin`. Apple Speech is the fallback when available. Spoken replies use the Mac's system voices. [Whisper.cpp model](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-small-q5_1.bin)

</details>

## How it fits together

- **Reader.** PDF.js renders the document in the browser. The library stores PDFs and reading state locally. The proof roadmap maps the main claim and supporting steps back to the paper.
- **Tutor.** A Mac-hosted Node server sends the relevant excerpt, question, or proof context to the learner's Codex CLI. In a proof turn, the context may include a crop of the current whiteboard. The tutor returns speech text, a grounded question, or editable drawing commands.
- **Notes.** IndexedDB stores local notes. When enabled for a paper, private Wi-Fi sync saves its PDF and whiteboard notes in SQLite on the Mac. Proof notes can also be exported as PDF.

The interface is available in English and Simplified Chinese. The tutor can reply in the language you use.

## Credits

Built by Mingyue Xu. [GitHub profile](https://github.com/marylin-mingyue)

Background recordings retain their individual licenses. The player and [track metadata](app/study-music-tracks.js) credit each creator, source, and license. Bundled recordings have been converted to AAC.
