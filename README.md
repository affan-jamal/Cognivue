# Cognivue: driver monitoring

Watches a driver through a webcam and raises an alarm when they look drowsy.

> **Built on someone else's work.** This project extends [driver_monitoring by jhan15](https://github.com/jhan15/driver_monitoring). The face tracking, the phone and texting detection and the trained model come from there. The drowsiness warning described below is what I added.

<p align="center">
  <img src="img/image_url_1.png" width="400" alt="The driver holds a phone to one ear and the screen reads: Driver action, Using Phone">
  <img src="img/image_url_2.png" width="400" alt="The screen turns red and reads: Warning, Drowsiness Detected">
</p>

## What I added

All of it is in `dms.py`:

- **Closed eyes:** a warning when the eyes stay closed for a little over 2 seconds.
- **Repeated yawning:** a warning after 4 yawning frames in a row.
- **The warning itself:** an alarm sound, a pulsing red screen and the message "Drowsiness Detected". Any key stops it.

I also renamed the labels on screen: a phone call shows as "Using Phone", and texting as "Distracted".

## What comes from the original project

- **Face tracking** (`facial_tracking/`): MediaPipe finds the face, and the distances between points around the eyes and mouth show whether the eyes are closed or the driver is yawning.
- **Action detection** (`net.py`, `models/model_split.h5`): a MobileNetV2 network trained on the [DMD dataset](https://github.com/Vicomtech/DMD-Driver-Monitoring-Dataset) to spot phone calls and texting, with YOLOv5 confirming that a phone is in the picture.

## Run it

Needs Python 3.11, a webcam and speakers. Python 3.12 and newer cannot install the TensorFlow version used here.

```bash
git clone https://github.com/affan-jamal/_Cognivue_Driver-monitoring-system.git
cd _Cognivue_Driver-monitoring-system
python -m venv venv
venv\Scripts\activate          # on Mac or Linux: source venv/bin/activate
pip install -r requirements.txt
python dms.py --checkpoint models/model_split.h5 --webcam 0
```

Use `--video <file>` for a recording. The first start downloads the MobileNet weights and the YOLOv5 code.

## Known limits

- The thresholds are fixed values in `dms.py` and `facial_tracking/conf.py`. They have not been tuned for different people, cameras or lighting.
- There is no accuracy measurement and there are no automated tests.
- It is a student project, not a safety device.
