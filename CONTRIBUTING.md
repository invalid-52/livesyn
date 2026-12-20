# Contributing to LiveSyn

Please open an [issue](https://github.com/invalid-52/livesyn/issues) to discuss the intended change. For a security concern, follow [the disclosure guide](SECURITY.md).

1. Fork the repository and branch from `main`. Use Node.js 26 and run `npm ci`.
2. Start the editor with `npm run dev`. Leave AI keys unset unless testing a trusted local change with synthetic data.
3. Keep each change focused. Add a regression test in `src/test` or alongside the affected module. Put cross-feature browser flows in `e2e`.
4. Run the following checks before opening a pull request.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

Include the reason for the change, how you tested it and any migration or privacy implications. For interface changes, check the keyboard path and both themes at a small phone width and a desktop width. Use synthetic documents for screenshots.

Preserve existing workspace data and the opt-in boundary around external requests. Keep generated files, credentials and private documents out of the repository. If a runtime dependency changes, review its license and update [third-party notices](public/third-party-notices.txt).
