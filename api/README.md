# Leaderboard API

A Scaleway Serverless Function between the game and the Grist document, so the
Grist API key never reaches the browser. See [handler.js](handler.js) for the
routes.

- URL: https://mouseislava9a1bpaci-leaderboard.functions.fnc.fr-par.scw.cloud
- Scaleway: namespace `mouse-is-lava` (fr-par), function `leaderboard`, runtime node24
- Grist: team `mouse-is-lava`, table `Scores`
- Secrets on the namespace: `GRIST_API_KEY`, `GRIST_DOC_URL`; variable `ALLOWED_ORIGINS`

## Try it locally

Put `GRIST_API_KEY` and `GRIST_DOC_URL` in `../.env` (git-ignored), then:

```
node api/try-local.cjs
```

It writes a test row to Grist: delete it afterwards.

## Deploy

```
cd api && zip -q /tmp/leaderboard.zip handler.js package.json
scw function deploy namespace-id=cd48e8b7-9bf6-4a16-8da9-57265cf8b946 name=leaderboard runtime=node24 zip-file=/tmp/leaderboard.zip
```

## Change a secret

```
scw function namespace update cd48e8b7-9bf6-4a16-8da9-57265cf8b946 \
  secret-environment-variables.0.key=GRIST_API_KEY secret-environment-variables.0.value=<new key>
```
