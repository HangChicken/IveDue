# Browser checks against the Learn simulator

Real Chrome (branded builds ignore `--load-extension`), driven over CDP with `Extensions.loadUnpacked`.

```bash
node tests/sim/server.mjs &                                   # https://127.0.0.1:8443 as learn.ivey.ca + apps2.ivey.ca
node tests/sim/e2e/run-rooms.mjs "$PWD" connected             # Breakout finder end to end (pre-grants apps2)
node tests/sim/e2e/run-rooms.mjs "$PWD" prompt                # not-connected prompt
node tests/sim/e2e/probe.mjs "$PWD" "https://learn.ivey.ca/calendar" calendar-dark --nosync
node tests/sim/e2e/probe.mjs "$PWD" "https://learn.ivey.ca/?new=1" newdash --nosync "--click=#primaryNavToggle"
node tests/sim/e2e/site-serve.mjs "$PWD"                      # product site at http://localhost:8788
```

Screenshots land in `tests/sim/e2e/shots/`. Certs: `tests/sim/certs/` (git-ignored; regenerate with openssl, SAN learn.ivey.ca + apps2.ivey.ca).
