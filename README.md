# Cognivue

**Close your eyes for 1.5 seconds at 100 km/h and you drive 42 metres blind. Cognivue watches the driver through a camera and sounds an alarm when the eyes stay closed.**

[![CI](https://github.com/affan-jamal/Cognivue/actions/workflows/ci.yml/badge.svg)](https://github.com/affan-jamal/Cognivue/actions/workflows/ci.yml)
![Python 3.13](https://img.shields.io/badge/Python-3.13-005a38)
![Runs with Docker](https://img.shields.io/badge/runs%20with-Docker-005a38)

![A road at first light goes dark while the driver's eyes are closed, a number counts the metres, and a red screen says Wake up](docs/demo.webp)

**For developers:** FastAPI and MediaPipe measure 478 points on the face, and the browser decides when to warn. In 15 minutes of drivers acting drowsy it caught 26 of 29 long eye closures, with one false alarm. Tested in CI, runs in Docker. [How it works](#how-it-works) · [How well it works](#how-well-it-works)

[Start](#start-in-4-steps) · [Try it](#now-try-it) · [Help](#help-it-does-not-work) · [For grown-ups](#for-grown-ups)

> [!WARNING]
> Cognivue is a student project, not a safety device. It misses things. A tired driver has to stop and sleep.

## Start in 4 steps

You need a computer with a camera and sound.

### 1. Get Docker

Docker is the box that Cognivue lives in. **Ask a grown-up to help with this step.**

👉 **[Download Docker Desktop](https://www.docker.com/products/docker-desktop/)**, install it and open it.

### 2. Get Cognivue

👉 **[Download Cognivue](https://github.com/affan-jamal/Cognivue/archive/refs/heads/main.zip)**

It comes in a zipped folder. On Windows, right-click it and choose **Extract All**. On a Mac, double-click it.

### 3. Double-click the start file

Open the new folder and double-click:

| Your computer | Double-click this |
|---|---|
| Windows | **`start.bat`** |
| Mac | **`start.command`** |

A window with writing opens. The first time, it works for a few minutes. Go and get a drink. 🥤

<details>
<summary>The computer asks if this file is safe</summary>

<br>

It asks that about every file from the internet.

- **Windows:** click **More info**, then **Run anyway**.
- **Mac:** open **System Settings**, then **Privacy & Security**, scroll down and click **Open Anyway**.

</details>

### 4. Say yes to the camera

Cognivue opens by itself. Click **Start watching**. When the browser asks, click **Allow**.

That's it. You are the driver now!

## Now try it

Do this at a table, never in a moving car. The alarm is loud, so click **Test the alarm** first.

| Do this | This happens |
|---|---|
| **Look at the screen.** Keep your head still for a few seconds. | <img src="docs/open.webp" width="420" alt="A road at sunrise and a green sign: Eyes open"><br>The sign is green. Cognivue sees your eyes. |
| **Close your eyes** and count to two. | <img src="docs/closed.webp" width="420" alt="A dark screen with a big number of metres"><br>The road goes dark. The number shows how far a car drives while you see nothing. |
| **Keep them closed.** | <img src="docs/alarm.webp" width="420" alt="A red screen: Wake up"><br>**Wake up!** Press any key to stop the noise. |
| **Look out of the window** and count to three. | <img src="docs/away.webp" width="420" alt="The road slides to the side and a blue sign says: Eyes on the road"><br>The road slides away. The blue sign wants you back. |
| **Hold up a phone** and count to three. | <img src="docs/phone.webp" width="420" alt="The road is blurred and a blue sign says: Put the phone down"><br>The road goes blurry, because you are not looking at it. |

Click **End trip** to see your whole drive and how far you drove blind.

**To stop,** go back to the window with the writing and press any key. (On a Mac, press Enter.)

### What do you think?

<details>
<summary>You close your eyes for one and a half seconds at 100 km/h. How far does the car go?</summary>

<br>

**42 metres.** That is as long as about ten cars in a row.

</details>

<details>
<summary>You yawn three times. What does Cognivue say?</summary>

<br>

**Take a break.** Yawning often means that you are tired. Try it, but keep your hand away from your mouth, or it cannot see the yawn.

</details>

<details>
<summary>You hide under the table. What does Cognivue say?</summary>

<br>

**Not watching.** It never pretends that all is well when it cannot see you.

</details>

## Help! It does not work

| What happens | What to do |
|---|---|
| The window says Docker is waking up and nothing happens | Open Docker Desktop yourself and wait until it says that it is running. |
| No page opens | Type `localhost:8001` at the top of your browser. |
| No camera picture | Click the little camera or lock next to the address, choose **Allow**, and load the page again. |
| "Not watching" stays on the screen | Turn on a light and sit so that your whole face is in the little mirror. |
| No sound | Turn up the volume and click **Test the alarm**. |
| The alarm comes late | Close other programs, so the computer has time for Cognivue. |

---

## For grown-ups

Cognivue follows 478 points on the driver's face, up to 18 times a second, and warns about closed eyes, looking away, phones and tiredness. It runs on your own computer, and no picture is ever saved.

**With a terminal instead of the start file:**

```bash
git clone https://github.com/affan-jamal/Cognivue.git cognivue
cd cognivue
docker compose up --build        # then open http://localhost:8001
```

<details>
<summary>Without Docker</summary>

You need [uv](https://docs.astral.sh/uv/), which also installs the right Python.

```bash
uv sync
uv run uvicorn app.main:app --port 8001
```

On Linux, MediaPipe also needs `libegl1 libgl1 libgles2`.

</details>

### What it warns about

| Warning | When |
|---|---|
| Wake up | Both eyes closed for 1.5 seconds |
| Eyes on the road | Head turned away or down for 3 seconds |
| Put the phone down | A phone in view for 3 seconds |
| Take a break | Three yawns in ten minutes, or eyes closed for more than 15% of the last minute |
| Not watching | No face for 3 seconds, or no answer from the server for 2 seconds |

### How it works

```mermaid
flowchart LR
    A[Camera<br>in the browser] -->|one small picture<br>at a time| B[MediaPipe<br>478 points on the face]
    A -->|twice a second| C[EfficientDet<br>finds a phone]
    B -->|eyes, mouth,<br>head angle| D[Browser judges<br>how long it lasts]
    C --> D
    D --> E[Road, signs<br>and alarm]
```

- **The server measures, the browser judges.** The server keeps nothing between two pictures. All the rules are in one file without side effects, `app/static/watch.js`, and are tested second by second.
- **Your own posture is the reference.** Cameras hang at different angles, so head turns are measured from how you usually sit.
- **The road** is drawn by one shader. There is no 3D library and no build step. Without WebGL, the page shows a still road and works the same.

### How well it works

Measured on five recordings of real drivers acting drowsy ([DMD](https://github.com/Vicomtech/DMD-Driver-Monitoring-Dataset), 15 minutes, 9,011 readings), 240 photos of drivers with and without a phone (State Farm) and 500 photos with a known head angle.

| What | Found | False alarms |
|---|---|---|
| Eyes closed for 1.5 seconds or more | 26 of 29 | 1 in 15 minutes |
| Open yawns | 9 of 13 | 0 in 15 minutes |
| Yawns behind a hand | 0 of 10 | |
| Head turned 45 to 60 degrees | 91 of 95 | 0 of 55 straight heads |
| Phone, single photo from the side | 115 of 160 | 1 of 40 while driving, 8 of 40 with a hand at the hair |

The limits were chosen on this same material, so expect somewhat worse results with new people. On a computer that is busy with other work, readings slow down: in one test the alarm came 8 seconds late, and a phone was missed. Close heavy programs first.

**Not tested:** real sleepiness, real driving with bumps and low sun, night, sunglasses, and differences between skin tones.

### Put it online

Browsers open the camera only on HTTPS pages, so the production setup adds [Caddy](https://caddyserver.com), which gets a certificate by itself. Point a domain at your server, then:

```bash
cp .env.example .env      # set SITE_DOMAIN
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

A phone on the dashboard then needs a mobile connection to that server the whole time. Without one, the page says that it is not watching.

**Security:** the container runs without root, with a read-only file system and no extra rights. Uploads are limited to JPEG, 1 MB and 1280 pixels, and files built to keep the processor busy are refused. The page loads nothing from other sites. CI checks the dependencies and the image for known holes. There is no login and no limit per visitor, so put a rate limit in front of it before you share it widely.

### API

Both addresses take one JPEG as the request body.

```bash
curl --data-binary @tests/driver.jpg http://localhost:8001/api/v1/face
curl --data-binary @tests/phone.jpg http://localhost:8001/api/v1/phone
```

```json
{ "face": { "eyes_closed": 0.024, "mouth_open": 0.002, "yaw": -8.7, "pitch": -5.2, "roll": -0.6, "points": [[0.4638, 0.3978, -0.0178], "..."] } }
{ "phone": { "score": 0.727, "box": [0.3406, 0.6112, 0.1141, 0.1827] } }
```

`eyes_closed` and `mouth_open` go from 0 to 1. The angles are in degrees; right, up and clockwise in the picture are positive. Places are fractions of the picture. `face` and `phone` are `null` when there is none. `GET /healthz` answers once the models are loaded, and the local setup has interactive documentation at `/docs`.

### Develop

```bash
uv sync
uv run pre-commit install
uv run uvicorn app.main:app --reload

uv run pytest
node --test tests/*.test.mjs      # Node 22 or newer
```

```
start.bat, start.command   start everything with a double-click
app/main.py                the API, its limits and the web server
app/vision.py              measures the face and finds the phone
app/static/watch.js        decides when to warn
app/static/                the web page: scene.js draws the road, app.js runs it
models/                    MediaPipe's face and phone models
tests/                     Python and browser tests
deploy/Caddyfile           HTTPS for production
```

### Credits

- Code: [MIT licence](LICENSE), for this version only, not for the first one in the Git history. The models, pictures and typeface below keep their own licences.
- The first version was a desktop script built on [driver_monitoring by jhan15](https://github.com/jhan15/driver_monitoring). This version is a rewrite and contains none of that code or its models; they remain in the Git history.
- Face and phone models: [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache 2.0)
- Measuring: [DMD](https://github.com/Vicomtech/DMD-Driver-Monitoring-Dataset), State Farm Distracted Driver Detection. None of their pictures are in this repository.
- People in the demo: "The Human Factor in Driving" (1957, [Prelinger Archives](https://archive.org/details/200503_The_Human_Factor_In_Driving)), [Bob Hastings, 1946](https://commons.wikimedia.org/wiki/File:Bob_Hastings_Archie_Andrews_1946.JPG), and [two](https://stocksnap.io/photo/woman-portrait-HV6O4C5CZA) [photos](https://stocksnap.io/photo/senior-smartphone-XFLPCWOOVY) from StockSnap (CC0)
- Typeface: [Overpass](https://github.com/RedHatOfficial/Overpass) (SIL Open Font License)

Made by Affan Jamal · [LinkedIn](https://linkedin.com/in/affan-jamal) · [GitHub](https://github.com/affan-jamal)
