# Ghostplay

[Play at play.luckysolanki.com](https://play.luckysolanki.com)

- **Wordle** — Find a five-letter word in six guesses. Practice solo or race up to five friends.
- **Scribble** — Two to eight players take turns drawing and guessing. Each round offers three single-word prompts, with no repeats during a match.

Join a public match or create a private room and share the link or six-character code. A nickname is enough to play.

## Development

Use Node 22 and pnpm 9.15.4.

```sh
cp .env.example .env
pnpm install --frozen-lockfile
pnpm --filter @playarena/shared build
pnpm dev
```

The Next.js client runs at http://localhost:3000 and the Fastify and Socket.IO server at http://localhost:4000. Run `pnpm test`, `pnpm typecheck` and `pnpm build` before deploying. See [deployment details](DEPLOYMENT.md).

## Scribble prompts

The server uses curated starter words and filtered English nouns from [Princeton WordNet](https://wordnet.princeton.edu/) via wordnet-db 3.1.14. See the [WordNet license](apps/server/WORDNET-LICENSE.txt). Selection used wordfreq frequency estimates, category and definition filters, profanity lists and manual spot checks. The list is stored locally in apps/server/src/data/scribble-words.ts. The server reports its current size at /meta.
