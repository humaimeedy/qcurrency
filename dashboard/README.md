# Q-Currency Protocol Observatory

This localhost-only dashboard drives the real FastAPI preparation, presentation,
blind-routing, and recipient-local verification endpoints. It also displays the
saved simulation, smart-contract, end-to-end, matched Besu, and limited IBM
Quantum results. Interactive runs use Hardhat and do not change the
[archived Besu measurements](../outputs/processed/besu_matched/matched-v6-balanced).

## Run locally

Install the dashboard dependencies once:

```powershell
npm ci
```

Start the FastAPI service from the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn qcurrency_experiments.server:app --host 127.0.0.1 --port 8765
```

Start the local Hardhat node in a second window, following the
[setup instructions](../README.md#run-the-complete-localhost-prototype). In a
third window, start the dashboard from this directory:

```powershell
npm run dev
```

Open <http://localhost:3000>. The dashboard is configured for localhost and
does not require sign-in.

## Validate

```powershell
npm test
```

The test command builds the dashboard and checks that its displayed medians
and plots match the saved experiments. It also checks protocol wiring and metadata.
