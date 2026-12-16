# B002: home-address pass on `product-test-phone` (QA run log)

16 Dec 2026. Instance: `product-test-phone` from `.claude/launch.json`, port 5090, started by QA through `preview_start`. Service: the frozen copy `data/phone/service`, main 2ddde13. Sky: `data/sky-phone/sky/dist`, 6669def, entry `index-aCasl9ae.js` (the page served by the home address names the same file). Database `atlas_test`, `ForceDry` on, replay AI. All requests by HTTP from the PC to `127.0.0.1:5090` and to the home address (written here as HOME; the address is not recorded in git). Nothing was sent to the working `product`. The instance was stopped afterwards; port 5090 has no listener.

Start log (no password in it): «Atlas service started: database atlas_test, ForceDry True»; «Home network: home address HOME, address for the phone http://HOME:5090, router MAC …»; the service listens on `http://127.0.0.1:5090` and `http://HOME:5090`; «The checks of the cards are off: this instance cannot write».

| Criterion | Check | Result |
|---|---|---|
| 6 | `GET /` by the home address; by 127.0.0.1 | 200, 200; the page names `index-aCasl9ae.js` |
| 6 | `https://HOME:5090/` | no connection set up (TLS handshake fails, the service does not listen on https) |
| 7 (sky answer) | `GET /api/sky` by the home address | 200, JSON |
| simple mode | the sky page by the home address in the PC browser (headless Chrome), `?dry&debug` and `?dry&debug&tier=simple` | opens, the meter says «простой» in both (headless Chrome has no WebGPU) |
| 8 | `/swagger`, `/swagger/index.html`, `/swagger/index.js`, `/openapi/v1.json` by the home address | 404 ×4 |
| 8 | the same by 127.0.0.1 | `/swagger` 301 (to the index), `index.html` 200, `index.js` 200, `v1.json` 200 |
| 10 | `POST /api/questions?dry=true` with no `Origin`; `Origin: http://localhost:5090`; `http://127.0.0.1:5090`; by the home address with `Origin: http://HOME:5090` | 200 ×4 |
| 11 | `Origin: http://example.com`, `null`, `http://localhost:5091`, `https://localhost:5090`, `https://HOME:5090`, `http://localhost:5090.evil.com` | 403 `forbidden-origin`, detail «Запрос с чужого сайта отклонён.» ×6; no `Access-Control-*` header |
| 11 | `GET /api/sky` with `Origin: http://example.com` | 200, no `Access-Control-*` header |
| 12 | `Host: example.com`; `Host: [::1]:5090` | 400 ×2 |
| 12 | `Host: localhost:5090`; `Host: HOME:5090`; `Host: 127.0.0.1:5090` | 200 ×3 |

Not run (as agreed): the phone itself; the 19-row `Origin` table of T35б (done by the backend; spot-checked above); the «no new row in `atlas`» and trail-unchanged parts of criterion 11 (ForceDry instance on a copy; the dry questions write nothing). Result: pass, no bug.
