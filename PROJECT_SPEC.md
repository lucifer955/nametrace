# nametrace specification

## Purpose

Help developers choose a name for a package, CLI tool or open-source project before they publish it. This is decision support: it doesn't reserve names or prove ownership.

## Principles

- **Never call a taken name safe.** A failed or incomplete check is "unknown", never "free".
- **Explain every result.** No hidden scores.
- **Static only.** No backend, secrets, build step or third-party proxies.
- **Show results as they arrive.** One slow registry must not block the others.

## Checks

| Registry  | Endpoint                                                                 |
| --------- | ------------------------------------------------------------------------ |
| crates.io | `https://crates.io/api/v1/crates/{name}`                                 |
| npm       | `https://registry.npmjs.org/{name}`                                      |
| PyPI      | `https://pypi.org/pypi/{name}/json`                                      |
| NuGet     | `https://api.nuget.org/v3-flatcontainer/{name}/index.json`               |
| Homebrew  | `https://formulae.brew.sh/api/formula/{name}.json`                       |
| GitHub    | `https://api.github.com/search/repositories?q={name}+in:name&sort=stars` |

- For package registries, 200 is taken, 404 is free and anything else is unknown.
- On GitHub, an exact name with 100 or more stars is taken. Other matches are similar.
- If a popular exact match could be beyond the first 100 GitHub results, the check is unknown.
- Requests time out after 10 seconds and run one at a time per registry.

RubyGems, Maven Central and PowerShell Gallery don't allow the cross-origin reads this needs, so the app links to them.

## Risk

Only registries for the chosen kind of project count. The first rule that matches wins:

1. **High:** taken on a package registry
2. **Unknown:** a check failed
3. **Medium:** a popular GitHub repo has the same name
4. **Low:** none of the above

Names are ranked low, medium, unknown, high, then by number of conflicts.

## Input

- Up to 8 names, separated by spaces or commas
- Lower-cased, deduplicated, at most 64 characters
- Letters, digits, `.`, `_` and `-`, starting and ending with a letter or digit

## Code

- `src/registries.js`: registry lookups
- `src/risk.js`: kinds, risk rules and ranking
- `src/app.js`: state and rendering
- `test/`: unit tests for lookups and rules
