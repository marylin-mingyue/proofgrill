---
name: proofgrill
description: Start this repository's local ProofGrill reader and proof whiteboard with the learner's own Codex login. Use when asked to open the app, study a PDF in it, practice a proof on its whiteboard, or connect the learner's iPad to their Mac.
---

# ProofGrill

Run the existing app on the learner's computer. The default preview listens on loopback and the learner can enable private HTTPS from the library. The app's local bridge uses the learner's own Codex CLI session for paper questions and proof coaching.

## Open the app

1. Work from the repository root with `package-lock.json`, `scripts/preview.mjs`, and `app/index.html`. If those files are absent, ask the learner to open the ProofGrill repository in Codex.
2. Check `node --version` and `codex login status`. Node.js 24 is the tested runtime. The bridge expects the status “Logged in using ChatGPT”. If sign-in is missing, ask the learner to complete the official `codex login` browser flow with their own account. Read the status only. Leave credential files and environment secrets out of the workflow.
3. Reuse a working ProofGrill preview for the requested device if there is one. Otherwise, run `npm ci` if dependencies are missing or out of date, then run `npm run build`. For use on the computer, start `node scripts/preview.mjs 8798 --codex` in a retained session. Use another available loopback port if 8798 belongs to another service.
4. Verify that the library loads and that `GET /api/agent` on the selected preview returns `available: true`. Give the learner the exact library link. To use a paper, upload it in the library and open the whiteboard from the reader. For practice without a paper, use the library's whiteboard button.

## Connect an iPad

Open the Mac library and point the learner to “Connect iPad” in its toolbar. The dialog has the QR code, the first-time certificate download, and manual pairing if needed. [The repository README](../../../README.md#connect-an-ipad) describes the iPad steps. Keep the Mac awake while the iPad is connected. The reader's “Sync this paper” shares that paper and its whiteboard notes between their browsers.

Use the private HTTPS pairing flow on the learner's own network. Keep external hosting, public forwarding, and other users' access outside this workflow.

## Practice from materials

Open the whiteboard from the learner's PDF, or have them upload a handout from the whiteboard setup. The learner can choose a proof goal or ask the tutor to set one from the selected pages. The lightbulb gives one step after an attempt. Guide them to the variation button once the proof goal is justified.

For the bundled Independent Set exercise, choose **Try a sample proof** from Blackboard. [The demo walkthrough](../../../docs/proof-practice.md#reproduce-the-demo) covers the sample and PDF export.
