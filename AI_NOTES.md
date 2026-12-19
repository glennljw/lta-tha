# AI usage notes

| Step | What the AI did wrong | How I caught it | Fix |
|---|---|---|---|
| 7: user switching | `client.ts` read the user from `localStorage` on every request. All tabs share it, so a tab showing Priya sent Marcus's id after another tab switched user | Claude Code review traced where `X-User-Id` comes from, then reproduced it with two simulated tabs | Fixed in `client.ts`: each tab keeps the user in memory and reads `localStorage` only once, at page load. Checked by hand: after tab B switched to Marcus, tab A still sent `X-User-Id: u-eng-01` |
| 6: transitions | `DESIGN.md` says versions are never compared in JavaScript beforehand, but `changeStatus` does compare them | Claude Code compared README claims with the code, then removed each check and ran the tests | Kept the code, as both checks matter; README section 5 explains why. Corrected `DESIGN.md` to describe the early check as a fast path and the WHERE clause as the guard |
| 12: final check | `BUILD_GUIDE.md` says to clone into `/tmp`, which Colima doesn't share with containers by default, so `faultdesk_test` is never created | A clean copy under `/private/tmp` started without the test database | Clone under the home folder instead |
