# What to wear

A private wardrobe app: photos of your clothes on a rail, and outfit ideas
made only from pieces you own. Each account has its own closet.

## Run it locally

Needs Node 24 and pnpm.

```bash
pnpm install
cp .env.example .env
printf '\nAPP_SECRET=%s\n' "$(openssl rand -base64 32)" >> .env
pnpm migrate            # creates or updates the database, safe to repeat
pnpm user ana --admin   # asks for a password; leave out --admin for others
pnpm dev                # http://localhost:3000
```

To open the development server from a phone on the same network, set
`DEV_ORIGINS` in `.env` to this computer's address (for example
`192.168.1.20`), restart, and visit `http://192.168.1.20:3000`.

## Accounts

There is no sign-up page. Accounts are made on the command line:

```bash
pnpm user ana --admin            # can open Settings
pnpm user ben                    # everything except Settings
pnpm user ana --reset-password   # also signs ana out everywhere
```

## AI

Sign in as the admin and open Settings to choose the AI provider, its key and
its models. Changes apply at once, without a restart. "Pretend AI" needs no key
and makes up its answers, for trying the app out.

- **ChatGPT plan (Codex)** signs in with a ChatGPT subscription instead of a
  key. It uses a private OpenAI service that can change without notice, and
  photos from every account in the app count toward that one plan.
- **Clean up new photos** is off until you turn it on. It has the AI remove the
  background and smooth out wrinkles, one call per photo. The real photo is
  always kept, and it is the one the AI looks at.
- **AI calls allowed per day** covers all accounts together. Tokens used by
  each call are in the log.

## Environment variables

They are checked at startup, and the app stops with a message if one is wrong.

- `APP_SECRET` (required): encrypts the AI keys saved in Settings. At least 32
  characters. If it is lost or changed, enter the keys again.
- `DATA_DIR`: folder for the database and photos, `./data` unless set. A server
  started with `node server.js` needs a full path, such as `/data`.
- `PORT`: port of the production server, 3000 unless set.
- `HOSTNAME`: address the production server listens on, all of them unless set.
  Use `127.0.0.1` when the reverse proxy runs on the same machine.
- `DEV_ORIGINS`: development only, see above.
- `TUNNEL_NETWORK`: Docker only, the network `cloudflared` is on. `tunnel`
  unless set.

## Run it in Docker, behind a Cloudflare tunnel

For a server where `cloudflared` already runs in Docker. The app opens no port
on the server: `cloudflared` reaches it over a Docker network they share.

1. Get this project onto the server, open its folder, and see which network
   `cloudflared` is on (use your container's name):

   ```bash
   docker inspect cloudflared --format '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}'
   ```

   If it only says `bridge`, containers there can't find each other by name.
   Make a network and add `cloudflared` to it. If that container is managed by
   its own compose file, add the network there too, or it is lost when the
   container is recreated.

   ```bash
   docker network create tunnel
   docker network connect tunnel cloudflared
   ```

   If it says `host`, it can't join a network. Remove both `networks` parts from
   `compose.yaml`, add `ports: ["127.0.0.1:3000:3000"]` to the app, and use
   `http://localhost:3000` in step 4.

2. Write the settings. Put the network's name in place of `tunnel` if yours is
   different:

   ```bash
   printf 'APP_SECRET=%s\nTUNNEL_NETWORK=tunnel\n' "$(openssl rand -base64 32)" > .env
   ```

3. Build it, start it and make the accounts:

   ```bash
   docker compose up -d --build --wait
   docker compose exec what-to-wear node scripts/user.ts ana --admin
   ```

4. In the Cloudflare dashboard, add a public hostname (also called a published
   application) to the tunnel, with the
   service `http://what-to-wear:3000`. Cloudflare provides the HTTPS.

To update, get the new version of the project and run
`docker compose up -d --build --wait` again. The database is updated on every
start. For logs, use `docker compose logs -f`.

**Back up and restore.** The closet is in the Docker volume `closet`.
`docker compose down -v` deletes it; without `-v` it stays.

```bash
docker compose stop
docker compose run --rm -T what-to-wear tar -czf - -C /data . > closet-backup.tar.gz
docker compose start
```

To restore, or to bring a closet from another computer, do this before the first
start, while the volume is still empty, and use the same `APP_SECRET`:

```bash
docker compose build
docker compose run --rm -T what-to-wear tar -xzf - -C /data < closet-backup.tar.gz
docker compose up -d --wait
```

To make that file on a Mac where the app ran without Docker, stop the app first:

```bash
COPYFILE_DISABLE=1 tar --no-xattrs -czf closet-backup.tar.gz -C data .
```

A ChatGPT sign-in should be used by one copy of the app only. After moving, sign
in again in Settings.

## Run it on a server without Docker

```bash
pnpm install
pnpm build
pnpm migrate   # after every update, before starting
pnpm start
```

`pnpm build` needs internet, to download the fonts that the app then serves
itself.

It also makes `.next/standalone`, a folder that runs without the rest of the
project. The Docker image is made from it. It holds no secrets and no photos. Build it on the
same kind of system it will run on. Inside it:

```bash
node scripts/migrate.ts
node scripts/user.ts ana --admin
node server.js
```

- `GET /healthz` answers `ok`, or 503 when the database can't be used or
  `migrate` has not been run.
- Logs go to standard output.
- On `SIGTERM` the server finishes what it is doing and stops. AI work that is
  cut off starts again the next time that person opens the app.
- Run one copy at a time. The database is a file, and login limits are kept in
  memory.

### Behind a reverse proxy

HTTPS is required: browsers only keep the login cookie over a secure
connection. The proxy must pass on the original host and the visitor's address,
and accept uploads of 25 MB. For nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 30m;
}
```

AI answers arrive in the background, so they need no longer timeouts.

## Put it on a phone

Open the site and sign in. On iPhone, tap Share, then Add to Home Screen. On
Android, open the browser menu and choose Install or Add to Home screen. An
iPhone may ask you to sign in once more in the installed app.

## Back up and restore without Docker

Everything worth keeping is in `DATA_DIR`. Stop the app first, so the database
is not copied halfway through a change:

```bash
tar -czf closet-backup.tar.gz -C /path/to/DATA_DIR .
```

To restore, stop the app, unpack into an empty folder, point `DATA_DIR` at it,
update the database and start again:

```bash
mkdir -p /path/to/new-folder
tar -xzf closet-backup.tar.gz -C /path/to/new-folder
pnpm migrate
```

Keep `APP_SECRET` somewhere safe too, but not next to the backup: together they
reveal the AI keys. Without it, everything else still works after a restore.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e           # builds the app and drives it in a browser
```

After changing `lib/db/schema.ts`, run `pnpm db:generate` and commit the result.
All interface text is in `lib/strings.ts`.
