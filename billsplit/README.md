# Split Bill Calculator

A small trip expense app with a Python backend and a static frontend.

## Features

- Create multiple trips and remember them in `data/trips.json`
- Add friends to each trip
- Add expenses with payer and split participants
- Automatically calculate balances and settlement payments
- Delete mistaken expenses

## Run

```powershell
python server.py
```

Open `http://127.0.0.1:8000`.

## Run in Android Studio

Open this folder in Android Studio:

```text
C:\billsplit
```

Then wait for Gradle sync and click **Run**. The Android app uses a WebView and saves trip memory on the phone with browser-style local storage, so it does not need the Python server.
