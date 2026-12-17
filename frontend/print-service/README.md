# POS Local Print Service (D-027, D-059, D-065)

Small zero-dependency Node.js 24 service that prints English ESC/POS receipts (58 mm and 80 mm),
cuts paper, kicks the cash drawer, and acts as a LAN relay for Android tablets.

## Run locally (emulator mode)

```powershell
cd frontend/print-service
node server.mjs
```

On first start it creates `config.json` with a random pairing token and listens on
`http://127.0.0.1:19100`. Paste the token into `/pos/settings/hardware` (PG-43).

## Windows startup install

```powershell
powershell -ExecutionPolicy Bypass -File installer\install-windows.ps1 -AllowedOrigin "https://your-pos-domain"
```

Pass `-RelayLan` on a shop PC to relay print jobs from Android tablets on the same LAN to a
network receipt printer.
