# Installation & First Run

AuthSim needs only **Python 3.8 or newer**. There are no other downloads and
nothing to install with `pip`.

## Step 1 — Check for Python

1. Open **Windows PowerShell** (press the Start button, type `PowerShell`,
   press Enter).
2. Type this and press Enter:

```powershell
python --version
```

- If you see something like `Python 3.11.5`, you are ready — skip to Step 3.
- If you see an error, or a version below 3.8, do Step 2.

## Step 2 — Install Python (only if needed)

The simplest way on Windows:

1. Open the **Microsoft Store**.
2. Search for **Python 3.12** (or the newest 3.x).
3. Click **Get / Install**.
4. When it finishes, close and reopen PowerShell and run `python --version`
   again.

> This installs the standard Python runtime only. AuthSim does not ask you to
> install any extra packages.

## Step 3 — Go to the framework folder

In PowerShell, move into the folder that contains `run.py`:

```powershell
cd auth-security-framework
```

(If you downloaded the whole Nexora repository, the full path might look like
`cd C:\Users\You\Downloads\IOS\auth-security-framework`.)

## Step 4 — Start the dashboard

```powershell
python run.py
```

- A message appears in PowerShell saying the dashboard is running.
- Your browser opens at `http://127.0.0.1:8733`.
- If the browser does not open on its own, type that address into your browser.

## Step 5 — Use it

1. Fill in the **Authorize the test** box (any lab/simulated scope is fine).
2. Tick the confirmation box and click **Authorize**.
3. Click any **simulated device** card to run an assessment.
4. Read the findings and download a report if you like.

## Step 6 — Stop it

Go back to the PowerShell window and press **Ctrl + C**.

---

## Where files go

When you save a report or run an assessment, AuthSim writes to a `workspace`
folder next to `run.py`:

- `workspace\logs\` — diagnostic logs (`authsim.log`, `assessments.jsonl`)
- `workspace\reports\` — the reports you save (HTML, Markdown, JSON)

You can change where these go by setting an environment variable before
starting:

```powershell
$env:AUTHSIM_DATA_DIR = "C:\authsim-output"
python run.py
```

## Changing the address or port

```powershell
$env:AUTHSIM_PORT = "9000"
python run.py
```

Then open `http://127.0.0.1:9000`.

---

## Troubleshooting

- **"python is not recognized"** — Python is not installed or not on your PATH.
  Do Step 2, then reopen PowerShell.
- **The page won't load** — make sure the PowerShell window still shows the
  "dashboard running" message; if you closed it, run `python run.py` again.
- **Port already in use** — another program is using the port. Set a different
  one with `$env:AUTHSIM_PORT` as shown above.
