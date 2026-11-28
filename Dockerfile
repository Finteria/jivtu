# Jiv's Apps at jiv.sajit.ch: the static site baked into a small Caddy image.
# The edge Caddy (edge container, ~/edge) proxies jiv.sajit.ch to this container on the "web" network.
FROM caddy:2
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY index.html sw.js manifest.webmanifest /srv/
COPY shared /srv/shared
COPY store /srv/store
COPY apps /srv/apps
COPY audio /srv/audio
# Cloudflare tells browsers to keep .js/.css for 4 hours, so stamp each build's version on local
# script and stylesheet links: a deploy then reaches everyone straight away (pages themselves aren't cached).
# The service worker gets the same stamp, so phones replace their offline copy on the next visit.
ARG VERSION=dev
RUN find /srv -name '*.html' -exec sed -i -E 's#((src|href)="[^":]+\.(js|css))"#\1?v='"$VERSION"'"#g' {} + \
 && sed -i "s/__VERSION__/$VERSION/" /srv/sw.js
