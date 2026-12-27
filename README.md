# nametrace

Compare project names and see which one is safest to publish. Free, open source, and runs entirely in your browser.

**Try it: [nametrace.vercel.app](https://nametrace.vercel.app)**

## Features

- Compare up to 8 names at once, ranked safest first
- Checks crates.io, npm, PyPI, NuGet, Homebrew formulae and GitHub
- Choose what you're publishing, so only the registries that matter count
- Every risk level comes with its reason
- Suggests variations of a name and checks them when you add them
- Shareable links, such as [`?names=foo,bar&for=rust`](https://nametrace.vercel.app/src/index.html?names=foo,bar&for=rust)
- Light and dark themes, on desktop and phone

## How risk is decided

| Risk    | Meaning                                                      |
| ------- | ------------------------------------------------------------ |
| High    | Taken on a registry you chose                                |
| Unknown | A check failed, so the name can't be called clear            |
| Medium  | A GitHub repo with 100 or more stars has exactly this name   |
| Low     | None of the above                                            |

## Run it locally

```bash
npm install
npm start
```

Run the tests with `npm test` (Node 20 or later).

## Hosting

The live site runs on Vercel, which deploys every change to `main`. The app is plain static files with no build step, so any static host works.

## Limits

- GitHub allows 10 searches a minute without signing in, and each name uses one. If you hit the limit, wait a minute and choose "Retry failed checks".
- RubyGems, Maven Central and PowerShell Gallery can't be read reliably from a browser, so the app links to them instead.
- A free name isn't reserved. Registries may still refuse it, for example if it's too close to an existing name.
- This isn't a trademark search.

## Privacy

There is no server, account or tracking. Your browser sends the names you enter directly to the registries it checks. Fonts load from Google Fonts.

## Add a registry

Add an entry to `REGISTRIES` in `src/registries.js`, then add its key to the matching kinds in `src/risk.js`. Its API must allow cross-origin requests, including on 404 responses.

## License

[MIT](LICENSE)
